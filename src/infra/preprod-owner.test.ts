import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { sqlScript } from "./contract/database";

// The owner's account in pre-production (#769): ci/preprod/owner.sh guards, then the SQL it sends,
// run twice on local Supabase after the demo set, in one transaction that is rolled back.
const preprodRef = "flezuosnpafwcnoubdiu";
const email = "owner-769@example.test";

function runOwner(env: Record<string, string>) {
  const result = spawnSync("bash", ["ci/preprod/owner.sh"], {
    encoding: "utf8",
    // Only what the script reads: the runner's own PREPROD_OWNER_EMAIL or token never leaks in.
    env: { NODE_ENV: "test", PATH: process.env.PATH ?? "", PREPROD_OWNER_DRY_RUN: "1", ...env },
  });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

describe("pre-production owner account script", () => {
  it("is skipped with a warning when the e-mail secret is missing", () => {
    const { status, out } = runOwner({ SUPABASE_PROJECT_REF: preprodRef });

    expect(status).toBe(0);
    expect(out).toContain("::warning::PREPROD_OWNER_EMAIL");
    expect(out).not.toContain("set_config");
  });

  it("refuses a project that is not pre-production", () => {
    const { status, out } = runOwner({
      PREPROD_OWNER_EMAIL: email,
      SUPABASE_PROJECT_REF: "productionref0000000",
    });

    expect(status).toBe(1);
    expect(out).toContain("::error::SUPABASE_PROJECT_REF");
    expect(out).not.toContain("set_config");
  });

  it("refuses an e-mail that could break out of the SQL string", () => {
    const { status, out } = runOwner({
      PREPROD_OWNER_EMAIL: "x'); drop table profiles; --@example.test",
      SUPABASE_PROJECT_REF: preprodRef,
    });

    expect(status).toBe(1);
    expect(out).toContain("::error::PREPROD_OWNER_EMAIL");
    expect(out).not.toContain("drop table");
  });

  it("masks the e-mail in the logs and sets it before the owner SQL", () => {
    const { status, out } = runOwner({
      PREPROD_OWNER_EMAIL: email,
      SUPABASE_PROJECT_REF: preprodRef,
    });

    expect(status).toBe(0);
    expect(out).toContain(`::add-mask::${email}`);
    expect(out).toContain(`select set_config('preprod.owner_email', '${email}', false);`);
    expect(out).toContain("insert into league_members");
  });
});

const demo = readFileSync("supabase/preprod/demo.sql", "utf8");
const strip = (sql: string) => sql.replace(/^begin;$/m, "").replace(/^commit;$/m, "");

function ownerSql(): string {
  const { out } = runOwner({ PREPROD_OWNER_EMAIL: email, SUPABASE_PROJECT_REF: preprodRef });
  return strip(
    out
      .split("\n")
      .filter((line) => !line.startsWith("::"))
      .join("\n"),
  );
}

const owner = `(select id from auth.users where email = '${email}')`;
const player = (n: number) => `'00000000-0000-4000-9000-${String(n).padStart(12, "0")}'`;
// Only the leagues of the demo set and of these tests are read: the other test files create, close
// and delete leagues at the same time, between the script and the check (#2760).
const demoLeague = (n: number) => `'00000000-0000-4000-9a00-${String(n).padStart(12, "0")}'`;
const demoManager = (n: number) => `'00000000-0000-4000-9b00-${String(n).padStart(12, "0")}'`;
const league = (n: number) => `'00000000-0000-4000-9781-${String(n).padStart(12, "0")}'`;
const joined = (table: "league_members" | "manager_members", leagues: string[]) =>
  `(select count(*) from ${table} where user_id = ${owner} and league_id in (${leagues.join(", ")}))`;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  describe("pre-production owner account", () => {
    it("joins only the leagues a player could join, once, when it runs twice", () => {
      const body = ownerSql();
      // Without the pseudo « admin » taken by someone else (local data may hold one).
      const free = `update profiles set pseudo = 'was-admin-' || left(id::text, 8)
                    where private.pseudo_key(pseudo) = 'admin';`;
      // Next to the three demo leagues, which all have an event still to predict (#1202): one without
      // a competition yet, one whose only competition is over, one Manager league with a place left
      // but its mercato open.
      const leagues = `insert into leagues (id, name, owner_id)
        values (${league(3)}, 'Sans compétition 2760', ${player(1)}),
               (${league(4)}, 'Terminée 2760', ${player(1)});
        insert into league_competitions (league_id, competition_id)
        select ${league(4)}, id from competitions where slug = 'demo-meeting-rabat';
        insert into manager_leagues (id, name, is_public, owner_id, rules, player_target,
                                     mercato_starts_at, mercato_opened_at)
        values (${league(5)}, 'Mercato ouvert 2760', false, ${player(1)},
                (select rules from manager_rules), 4, now(), now());
        insert into manager_members (league_id, user_id) values (${league(5)}, ${player(1)});`;
      const check = `select json_build_object(
        'accounts', (select count(*) from auth.users where email = '${email}'),
        'admin', (select is_admin from profiles where id = ${owner}),
        'owner', (select coalesce(bool_and(id = ${owner}), false) from profiles where is_owner),
        'pseudo', (select pseudo from profiles where id = ${owner}),
        'official', (select count(*) from leagues l join league_members m on m.league_id = l.id
                     where l.is_official and m.user_id = ${owner})
                    = (select count(*) from leagues where is_official),
        'demo', ${joined("league_members", [demoLeague(1), demoLeague(2), demoLeague(3)])},
        'noCompetition', ${joined("league_members", [league(3)])},
        'over', ${joined("league_members", [league(4)])},
        'openMercato', ${joined("manager_members", [demoManager(1), demoManager(2), demoManager(3), league(5)])}
      )::text;`;
      const output = sqlScript(
        `begin;\n${strip(demo)}\n${free}\n${leagues}\n${body}\n${check}\n${body}\n${check}\nrollback;\n`,
      );
      const runs = output
        .split("\n")
        .filter((line) => line.startsWith("{"))
        .map((line) => JSON.parse(line) as unknown);

      const expected = {
        accounts: 1,
        admin: true,
        owner: true,
        pseudo: "admin",
        official: true,
        demo: 3,
        noCompetition: 1,
        over: 0,
        openMercato: 0,
      };
      expect(runs).toEqual([expected, expected]);
    });

    it("joins only the Manager leagues a player could still join (#781)", () => {
      const body = ownerSql();
      // Next to the demo league (mercato open), one with places, one full at its target of 4.
      const leagues = `insert into manager_leagues (id, name, is_public, owner_id, rules, player_target)
        values (${league(1)}, 'Places 781', false, ${player(1)}, (select rules from manager_rules), 4),
               (${league(2)}, 'Pleine 781', true, ${player(1)}, (select rules from manager_rules), 4);
        insert into manager_members (league_id, user_id)
        values (${league(1)}, ${player(1)}),
               (${league(2)}, ${player(1)}), (${league(2)}, ${player(2)}),
               (${league(2)}, ${player(3)}), (${league(2)}, ${player(4)});`;
      const check = `select json_build_object(
        'demo', exists (select 1 from manager_members where user_id = ${owner}
                        and league_id = ${demoManager(1)}),
        'places', exists (select 1 from manager_members where user_id = ${owner}
                          and league_id = ${league(1)}),
        'full', (select count(*) from manager_members where league_id = ${league(2)})
      )::text;`;
      // An earlier run (before #781) had put the owner in the full league as a 5th player.
      const extra = `insert into manager_members (league_id, user_id) values (${league(2)}, ${owner});`;
      const output = sqlScript(
        `begin;\n${strip(demo)}\n${leagues}\n${body}\n${extra}\n${body}\n${check}\nrollback;\n`,
      );
      const line = output.split("\n").find((l) => l.startsWith("{"))!;

      expect(JSON.parse(line)).toEqual({ demo: false, places: true, full: 4 });
    });

    it("keeps an account that already exists and makes it admin", () => {
      const body = ownerSql();
      const existing = `insert into auth.users (id, email) values
          ('00000000-0000-4000-9769-000000000001', '${email}');
        insert into profiles (id, pseudo, age_confirmed_at)
        values ('00000000-0000-4000-9769-000000000001', 'Owner 769', now());`;
      const check = `select json_build_object(
        'accounts', (select count(*) from auth.users where email = '${email}'),
        'admin', (select is_admin from profiles where id = '00000000-0000-4000-9769-000000000001')
      )::text;`;
      const output = sqlScript(`begin;\n${existing}\n${body}\n${check}\nrollback;\n`);
      const line = output.split("\n").find((l) => l.startsWith("{"))!;

      expect(JSON.parse(line)).toEqual({ accounts: 1, admin: true });
    });
  });
} else {
  describe("pre-production owner account", () => {
    const message = "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set";
    if (process.env.REQUIRE_SUPABASE_TESTS) {
      it("has a local Supabase configured", () => {
        throw new Error(message);
      });
    } else {
      it.skip(`is skipped: ${message}`, () => {});
    }
  });
}
