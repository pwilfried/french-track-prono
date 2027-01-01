import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { sql } from "./contract/database";

// The attack map (#2361) against the real database: a function or a table opened to the API without
// its line in the map, or with other roles than the map says, fails here.
const MAP = "docs/securite/carte-des-attaques.md";
const HINT = `a line is missing, extra or has other roles in ${MAP}`;
const local = process.env.NEXT_PUBLIC_SUPABASE_URL;

/** « `name` | roles » of the lines of the map whose first cell is code, in the sections named. */
function mapped(section: string): string[] {
  const text = readFileSync(MAP, "utf8").split(`\n## ${section}\n`)[1] ?? "";
  return text
    .split(/\n## /)[0]!
    .split("\n")
    .flatMap((line) => /^\| `([^`]+)` +\| ([^|]+?) +\|/.exec(line)?.slice(1, 3).join(" | ") ?? [])
    .sort();
}

const real = (query: string): string[] =>
  (JSON.parse(sql(`select coalesce(json_agg(line), '[]') from (${query}) x`)) as string[]).sort();

const OPEN_FUNCTIONS = `
  select p.oid::regprocedure::text || ' | ' || concat_ws(', ',
      case when has_function_privilege('anon', p.oid, 'execute') then 'visiteur' end,
      case when has_function_privilege('authenticated', p.oid, 'execute') then 'connecté' end) as line
  from pg_proc p
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
    and (has_function_privilege('anon', p.oid, 'execute')
         or has_function_privilege('authenticated', p.oid, 'execute'))
    and not exists (select 1 from pg_depend d
                    where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')`;

const READABLE_TABLES = `
  select c.relname || ' | ' || concat_ws(', ',
      case when has_any_column_privilege('anon', c.oid, 'select') then 'visiteur' end,
      case when has_any_column_privilege('authenticated', c.oid, 'select') then 'connecté' end) as line
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
    and (has_any_column_privilege('anon', c.oid, 'select')
         or has_any_column_privilege('authenticated', c.oid, 'select'))`;

describe.skipIf(!local)("the attack map", () => {
  it("has one line for each SQL function open to visitors or players, with who may call it", () => {
    expect(mapped("Fonctions SQL"), HINT).toEqual(real(OPEN_FUNCTIONS));
  });

  it("has one line for each table or view the API reads, with who may ask for it", () => {
    expect(mapped("Tables et vues"), HINT).toEqual(real(READABLE_TABLES));
  });
});

if (!local && process.env.REQUIRE_SUPABASE_TESTS) {
  it("has a local Supabase configured", () => {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
  });
}
