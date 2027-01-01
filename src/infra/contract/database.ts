import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Direct access to the local Supabase database, for test set-up only (making an admin, creating
// an isolated event). The app never connects this way. Uses `psql` when it is installed, else the
// one inside the Supabase database container; the pre-production database when E2E_BASE_URL is set.
const url =
  process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
/** The container of the local database. */
export const DATABASE_CONTAINER = "supabase_db_french-track-prono";

function hasPsql(): boolean {
  try {
    execFileSync("psql", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/**
 * In the end-to-end tests (PUBLIC_CACHE_FLUSH_SECRET set by playwright.config.ts), a change made in
 * SQL bypasses the back-office, so the app's cache of public data is expired by hand (#693), and
 * the test goes on once the expiry has landed (#814, src/infra/contract/public-cache-flush.ts).
 * Synchronous like `sql`; does nothing if the app is not up, throws if the cache did not expire.
 */
function flushPublicCache(): void {
  const secret = process.env.PUBLIC_CACHE_FLUSH_SECRET;
  if (!secret) return;
  const target = `${process.env.PUBLIC_CACHE_FLUSH_URL ?? "http://localhost:3000"}/api/public-cache`;
  const headers = { "x-flush-secret": secret, ...vercelBypassHeaders() };
  const flusher = pathToFileURL(join(__dirname, "public-cache-flush.ts")).href;
  const script = `
    const { flushPublicCacheAndWait } = await import(${JSON.stringify(flusher)});
    const outcome = await flushPublicCacheAndWait(${JSON.stringify(target)}, ${JSON.stringify(headers)});
    if (outcome.kind === "failed") {
      console.error("public cache not expired: " + outcome.reason);
      process.exit(1);
    }`;
  // --no-warnings: Node runs the TypeScript file as it is, and says so on every call.
  execFileSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", script], {
    stdio: ["ignore", "ignore", "inherit"],
    timeout: 30_000,
  });
}

/**
 * The header that gets a request through Vercel Authentication on pre-production (#692), when the
 * VERCEL_AUTOMATION_BYPASS_SECRET is set (pre-production runs only); none otherwise.
 */
export function vercelBypassHeaders(
  env: Record<string, string | undefined> = process.env,
): Record<string, string> {
  const secret = env.VERCEL_AUTOMATION_BYPASS_SECRET;
  return secret ? { "x-vercel-protection-bypass": secret } : {};
}

let statementCount = 0;

/** How many statements this process has sent through `sql` (the e2e timings count them per test). */
export function sqlStatementCount(): number {
  return statementCount;
}

/**
 * Runs SQL on the test database (local, or pre-production: see onPreprod) and returns the first
 * column of the first row. `keepCache`: the app's cache of public data is left as is (a test that shows the cache at work).
 * `idempotent`: the write changes nothing the second time (a `delete … where slug = …`), so on
 * pre-production it is sent again after a timeout like a read (#2003).
 */
export function sql(
  statement: string,
  options: { keepCache?: boolean; idempotent?: boolean } = {},
): string {
  statementCount++;
  const output = onPreprod()
    ? sqlOnPreprod(statement, options.idempotent === true)
    : sqlOnLocal(statement);
  if (!options.keepCache && !/^\s*select\b/i.test(statement)) flushPublicCache();
  return output.trim().split("\n")[0] ?? "";
}

/**
 * `sql` for a test that fills tables by the hundreds, then brings their statistics up to date.
 * Postgres may last have counted them empty (its automatic analyze ran during the load that
 * preprod-demo.test.ts rolls back): it then picks a plan for a handful of rows, and `ranking_page`
 * went past the 8 s given to a player's request in every other test file (#2169).
 */
export function sqlBulk(statement: string, tables: string[]): string {
  const result = sql(statement);
  sql(`analyze ${tables.join(", ")}`, { keepCache: true });
  return result;
}

function sqlOnLocal(statement: string): string {
  const args = ["-tA", "-v", "ON_ERROR_STOP=1", "-c", statement];
  return hasPsql()
    ? execFileSync("psql", [url, ...args], { encoding: "utf8" })
    : execFileSync("docker", ["exec", DATABASE_CONTAINER, "psql", "-U", "postgres", ...args], {
        encoding: "utf8",
      });
}

/**
 * The end-to-end tests run against pre-production (once per version, before the tag, #695,
 * #743) when E2E_BASE_URL is set. Never set locally nor in the CI of a PR.
 */
export function onPreprod(): boolean {
  return Boolean(process.env.E2E_BASE_URL);
}

/** The pre-production Supabase project (preprod-e2e.yml, ci/preprod/owner.sh). */
export const PREPROD_PROJECT_REF = "flezuosnpafwcnoubdiu";

/**
 * The project the SQL of the end-to-end tests goes to on pre-production: the tests make and delete
 * data (#1361), so any project but the pre-production one is refused, production first.
 */
export function preprodProjectRef(env: Record<string, string | undefined> = process.env): string {
  const ref = env.SUPABASE_PROJECT_REF;
  if (!env.SUPABASE_ACCESS_TOKEN || !ref) {
    throw new Error("SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF are needed");
  }
  if (ref !== PREPROD_PROJECT_REF) {
    throw new Error(`${ref} is not the pre-production project: no test SQL there`);
  }
  return ref;
}

/** A statement that only reads, so that sending it twice changes nothing. */
export function isReadOnlyStatement(statement: string): boolean {
  return /^\s*select\b/i.test(statement) && !/\b(insert|update|delete|truncate)\b/i.test(statement);
}

/**
 * An answer of the Supabase Management API worth sending the query again. A write is sent again
 * only when the answer proves it did not run (#1553): an isolated 403 with a valid token (#1051), or
 * the API failing for a while to check a valid token (500 « Failed to check user auth status », then
 * 401 « Invalid access token », #888): the token is checked before the database is reached. A gateway
 * error (502, 503, 504, 544) may come after the write went through, and a resend then fails on a
 * duplicate key or doubles the writes of a database already short of disk IO: it is sent again for a
 * read only (`readOnly`). A real 403 still fails, after the retries, with Supabase's code and message.
 * Self-contained: its source is run as it is by sqlOnPreprod.
 */
export function isTransientPreprodError(status: number, body: string, readOnly = false): boolean {
  if (status === 403) return true;
  if (readOnly && [502, 503, 504, 544].includes(status)) return true;
  return (
    (status === 500 && body.includes("Failed to check user auth status")) ||
    (status === 401 && body.includes("Invalid access token"))
  );
}

/**
 * Runs SQL on the pre-production database through the Supabase Management API (no database
 * address nor IPv6 needed on the runner, as ci/preprod/load-sql.sh), synchronously like psql.
 * Prints the first column of the first row the way psql -tA does (t/f for booleans).
 */
function sqlOnPreprod(statement: string, idempotent = false): string {
  preprodProjectRef();
  // A passing error of the API (see isTransientPreprodError) sends the request again, up to 6 times
  // in all (#871, #888); a read hanging more than 20 s is cut and sent again (#1181). A write that
  // hangs or breaks may have run: it is not sent again (#1553). Any other error stops at once.
  const readOnly = idempotent || isReadOnlyStatement(statement);
  const script = `
    const readOnly = ${readOnly};
    const isTransient = ${isTransientPreprodError.toString()};
    let response;
    let text;
    for (let attempt = 1; ; attempt++) {
      try {
        response = await fetch(
          "https://api.supabase.com/v1/projects/" + process.env.SUPABASE_PROJECT_REF + "/database/query",
          {
            method: "POST",
            headers: {
              authorization: "Bearer " + process.env.SUPABASE_ACCESS_TOKEN,
              "content-type": "application/json",
            },
            body: JSON.stringify({ query: process.env.E2E_SQL }),
            signal: AbortSignal.timeout(20000),
          },
        );
        text = await response.text();
        if (!isTransient(response.status, text, readOnly)) break;
      } catch (error) {
        // A read that hangs or breaks (timeout, network) is sent again too; a write may have run.
        if (!readOnly || attempt === 6) throw error;
      }
      if (attempt === 6) break;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
    if (!response.ok) {
      console.error(response.status + " " + text);
      process.exit(1);
    }
    const rows = JSON.parse(text);
    const value = Array.isArray(rows) && rows[0] ? Object.values(rows[0])[0] : null;
    const shown =
      value === null || value === undefined ? "" : value === true ? "t" : value === false ? "f"
        : typeof value === "object" ? JSON.stringify(value) : String(value);
    process.stdout.write(shown);`;
  return execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    encoding: "utf8",
    env: { ...process.env, E2E_SQL: statement },
    timeout: 180_000,
  });
}

/** Runs a whole SQL script on the local database (psql, stopping at the first error); returns its output. */
export function sqlScript(script: string): string {
  const args = ["-tA", "-q", "-v", "ON_ERROR_STOP=1", "-f", "-"];
  return hasPsql()
    ? execFileSync("psql", [url, ...args], { encoding: "utf8", input: script })
    : execFileSync(
        "docker",
        ["exec", "-i", DATABASE_CONTAINER, "psql", "-U", "postgres", ...args],
        {
          encoding: "utf8",
          input: script,
        },
      );
}

/**
 * Takes a lock shared by every test file (Vitest runs them in parallel workers), for a row that
 * only exists once, like `manager_rules`. Returns the function that frees it. A lock older than
 * a minute is taken as left behind by a crashed worker.
 */
export async function lockSharedRow(name: string): Promise<() => void> {
  const dir = join(tmpdir(), `ftp-test-lock-${name}`);
  for (;;) {
    try {
      mkdirSync(dir);
      return () => rmSync(dir, { recursive: true, force: true });
    } catch {
      try {
        if (Date.now() - statSync(dir).mtimeMs > 60_000)
          rmSync(dir, { recursive: true, force: true });
      } catch {
        // Freed in between: try again.
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
}

/**
 * The athletes of the seed's start lists, ordered by id. Tests that borrow athletes take them
 * from here, never from the whole table: other test files create athletes with random ids and
 * delete them in parallel, so one of those could be picked and vanish before it is used.
 */
export const seedAthletes = `select distinct en.athlete_id as id from entries en
  join events ev on ev.id = en.event_id
  join competitions c on c.id = ev.competition_id
  where c.slug = 'ultimate-championship-2026' order by en.athlete_id`;

/**
 * A competition of its own, so that no other test (nor the seed counts) sees it: `open` events
 * whose predictions lock in an hour, then `locked` events already locked. Each has the same four
 * athletes on its start list; a fifth athlete is on none.
 */
export function createTestCompetition(counts: { open: number; locked?: number }): {
  competitionSlug: string;
  events: { eventId: string; athleteIds: string[]; locked: boolean }[];
  outsiderId: string;
} {
  const tag = crypto.randomUUID().slice(0, 8);
  const competitionSlug = `test-${tag}`;
  const ids = sql(
    `select string_agg(id::text, ',' order by id) from (${seedAthletes} limit 5) a`,
  ).split(",");
  const athleteIds = ids.slice(0, 4);
  const competitionId = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('${competitionSlug}', 'Test ${tag}', current_date, current_date + 1) returning id`);
  const plan = [
    ...Array.from({ length: counts.open }, () => false),
    ...Array.from({ length: counts.locked ?? 0 }, () => true),
  ];
  const events = plan.map((locked, index) => {
    const lock = locked ? "now() - interval '1 hour'" : "now() + interval '1 hour'";
    const eventId = sql(`
      with e as (
        insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
        values ('${competitionId}', 'test-event-${tag}-${index}', '100 m', 'F', now() + interval '1 day', ${lock})
        returning id
      ), s as (
        insert into entries (event_id, athlete_id)
        select e.id, a.id::uuid from e, unnest(array['${athleteIds.join("','")}']) as a(id)
        returning event_id
      )
      select id from e`);
    return { eventId, athleteIds, locked };
  });
  return { competitionSlug, events, outsiderId: ids[4]! };
}

/** One open event in a competition of its own (see createTestCompetition). */
export function createTestEvent(): {
  competitionSlug: string;
  eventId: string;
  athleteIds: string[];
  outsiderId: string;
} {
  const { competitionSlug, events, outsiderId } = createTestCompetition({ open: 1 });
  return {
    competitionSlug,
    eventId: events[0]!.eventId,
    athleteIds: events[0]!.athleteIds,
    outsiderId,
  };
}

/** A heat, not run yet, in the race of a final (#3145); `run` enters its result. */
export function addTestHeat(finalId: string): { run(): void } {
  const heat =
    sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
    select competition_id, slug || '-heat-' || substr(gen_random_uuid()::text, 1, 8), discipline,
           gender, lock_at, lock_at, 'series'
    from events where id = '${finalId}' returning id`);
  return {
    run() {
      sql(`with a as (${seedAthletes} limit 1), en as (
          insert into entries (event_id, athlete_id) select '${heat}', id from a
          returning event_id, athlete_id
        )
        insert into results (event_id, athlete_id, rank) select event_id, athlete_id, 1 from en`);
    },
  };
}

/** Puts a test player in a league of his own counting the competition, so he may predict (#311). */
export function joinTestLeague(userId: string, competitionSlug: string): void {
  sql(`with l as (
      insert into leagues (name, owner_id) values ('Ligue de test', '${userId}') returning id
    ), m as (
      insert into league_members (league_id, user_id, role) select id, '${userId}', 'owner' from l
    )
    insert into league_competitions (league_id, competition_id)
    select l.id, c.id from l, competitions c where c.slug = '${competitionSlug}'`);
}

/**
 * Gives a test league every joker of its game (#1361): the end-to-end tests hold whatever the
 * back-office switched off. The catalogue's `active` setting is neither read nor changed; since
 * #2043 a joker switched off is refused when put down, so a test plays a joker turned on (pgTAP,
 * supabase/tests/*_jokers.test.sql, league_joker_choice.test.sql).
 */
export function giveEveryJoker(game: "predictions" | "manager", leagueId: string): void {
  const table = game === "manager" ? "manager_league_jokers" : "league_jokers";
  sql(`insert into ${table} (league_id, kind)
       select '${leagueId}', kind from jokers where game = '${game}'
       on conflict do nothing`);
}

/**
 * The season competitions the Manager contract tests share (local Supabase only): invented, far
 * ahead, never finished. The end-to-end tests make their own instead (e2e/manager-season.ts, #1361).
 */
const MANAGER_SEASON_NAME = "Saison Manager";

/**
 * The ids of `count` competitions a Manager league can be created with (#644), first one first:
 * eligible (manager_competitions) and not finished, at least 6 for a league. Shared by every
 * contract test and made eligible again at each call: the Manager rule tests replace the eligible list for a
 * while. Their names are « Saison Manager 1 » to « Saison Manager 10 »; the first one is in Oslo,
 * of level « continental-tour-gold » (the picker reads both, #663).
 */
export function managerSeasonCompetitions(count = 6): string[] {
  return sql(`
    with c as (
      insert into competitions (slug, name, city, level, starts_on, ends_on)
      select 'test-manager-season-' || n, '${MANAGER_SEASON_NAME} ' || n,
             case when n = 1 then 'Oslo' end, case when n = 1 then 'continental-tour-gold' end,
             date '2030-01-07' + 7 * n, date '2030-01-07' + 7 * n
      from generate_series(1, 10) n
      on conflict (slug) do update set status = 'upcoming', city = excluded.city,
        level = excluded.level
      returning id, starts_on
    ), e as (
      insert into manager_competitions (competition_id) select id from c on conflict do nothing
    )
    select string_agg(id::text, ',' order by starts_on) from (
      select id, starts_on from c order by starts_on limit ${count}
    ) s`).split(",");
}

/**
 * `count` fictional players made in SQL, without a session (addresses in @example.test): enough of
 * them to go past PostgREST's 1 000 rows (#2147). Returns a query of their ids, to use in SQL.
 */
export function createFictionalPlayers(count: number): string {
  const tag = crypto.randomUUID().slice(0, 8);
  sqlBulk(
    `with u as (
      insert into auth.users (id, email)
      select gen_random_uuid(), 'many-${tag}-' || g || '@example.test' from generate_series(1, ${count}) g
      returning id, email
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, 'P${tag}' || split_part(split_part(email, '@', 1), '-', 3), now() from u`,
    ["profiles"],
  );
  // One table only: with a join, the delete below became three nested full scans when the statistics
  // still said the tables were empty, and held the CI for 25 minutes (#2167).
  return `select id from profiles where pseudo like 'P${tag}%'`;
}

/** Deletes those players once a file is done: left behind, they slow every later test that reads the
 * whole list of players (#2169). `players` is the query createFictionalPlayers returned. */
export function deleteFictionalPlayers(players: string): void {
  sql(`delete from auth.users where id in (${players})`);
}

/** Takes an athlete off the start list of a final players predicted (#3049). */
export function withdrawTestAthlete(eventId: string, athleteId: string): void {
  sql(`delete from entries where event_id = '${eventId}' and athlete_id = '${athleteId}'`);
  sql(`insert into entry_withdrawals (event_id, athlete_id) values ('${eventId}', '${athleteId}')`);
}
