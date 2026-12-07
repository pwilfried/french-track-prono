import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { onPreprod, sql } from "../src/infra/contract/database";

/**
 * What a player could meet if a run left it behind (#947): accounts, competitions, leagues,
 * Manager leagues, athletes, clubs, disciplines, polls, episodes, fun facts. Each one by its key,
 * and the column that names it in the error.
 */
const TABLES: Record<string, { key: string; label: string }> = {
  "auth.users": { key: "id", label: "email" },
  competitions: { key: "id", label: "slug" },
  leagues: { key: "id", label: "name" },
  manager_leagues: { key: "id", label: "name" },
  athletes: { key: "id", label: "slug" },
  clubs: { key: "id", label: "name" },
  disciplines: { key: "name", label: "name" },
  polls: { key: "id", label: "question" },
  announcements: { key: "id", label: "title" },
  fun_facts: { key: "id", label: "title" },
};

type Snapshot = Record<string, string[]>;

const snapshotFile = join(tmpdir(), "french-track-e2e-before.json");

const SEPARATOR = "\x1f";

/** A column of every row, on one line: sql() keeps the first line of psql's output only. */
function column(table: string, name: string, where = "true"): string[] {
  const values = sql(
    `select coalesce(string_agg(${name}::text, E'\\x1f'), '') from ${table} where ${where}`,
  );
  return values === "" ? [] : values.split(SEPARATOR);
}

/**
 * Global set-up: notes what the database holds before the run. In pre-production, where demo
 * players make leagues during the run, the competitions only: no player makes one (#1435).
 */
export default function noteWhatIsThere(): void {
  const before: Snapshot = {};
  for (const [table, { key }] of Object.entries(TABLES)) {
    if (!onPreprod() || table === "competitions") before[table] = column(table, key);
  }
  writeFileSync(snapshotFile, JSON.stringify(before));
}

/**
 * The statement that deletes the competitions made since the set-up, whatever their name (#1435):
 * a test that fails before its own clean-up, under a name ci/preprod/cleanup-e2e.sql does not know
 * (« Meeting Joker 1 … »), must not stay in front of the players. Null when the set-up noted
 * nothing: never every competition.
 */
export function deleteNewCompetitions(before: readonly string[]): string | null {
  if (before.length === 0) return null;
  const keep = before.map((id) => `'${id.replaceAll("'", "''")}'`).join(", ");
  return `delete from competitions where id::text not in (${keep})`;
}

/** Called by the global teardown, locally and in pre-production: see deleteNewCompetitions. */
export function deleteCompetitionsOfTheRun(): void {
  if (!existsSync(snapshotFile)) return;
  const before = JSON.parse(readFileSync(snapshotFile, "utf8")) as Snapshot;
  const statement = deleteNewCompetitions(before.competitions ?? []);
  if (statement) sql(statement);
}

/**
 * Called by the global teardown once ci/preprod/cleanup-e2e.sql has run: throws if the run left
 * anything it made, so a name the clean-up misses turns the CI red (#947). Nothing to compare
 * when the set-up did not run (pre-production).
 */
export function expectNothingLeft(): void {
  if (onPreprod()) return;
  const before = JSON.parse(readFileSync(snapshotFile, "utf8")) as Snapshot;
  const left: string[] = [];
  for (const [table, { key, label }] of Object.entries(TABLES)) {
    const known = new Set(before[table]);
    const added = column(table, key).filter((k) => !known.has(k));
    if (added.length === 0) continue;
    const keys = added.map((k) => `'${k.replaceAll("'", "''")}'`).join(", ");
    left.push(`${table}: ${column(table, label, `${key}::text in (${keys})`).join(", ")}`);
  }
  if (left.length > 0) {
    throw new Error(`the e2e run left data that cleanup-e2e.sql misses: ${left.join("; ")}`);
  }
}
