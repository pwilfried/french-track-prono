// The only file of the five roles that writes in the database, and only on the local one
// (rehearsal/local-only.ts); the full evening has its own, evening-world.ts. Prince's rule (#2928): everything else goes through the screens. The
// three writes allowed, and nothing more:
//   1. makeAdmin     gives the admin role, which no screen gives (docs/SETUP.md);
//   2. loadDemoSet   loads the demo set and the catalogue known before the meeting;
//   3. advance       lets time pass, by moving every time of a competition back together, or
//      advanceAll    every time of the game, what the players did included (#2929).
import { readFileSync } from "node:fs";

import { sqlScript } from "../src/infra/contract/database";
import { flushPublicCacheAndWait } from "../src/infra/contract/public-cache-flush";
import { CATALOGUE, MIXED_TEAMS, type Athlete } from "./catalogue";
import { LOCAL, assertLocal } from "./local-only";
import { hundredths } from "./marks";

const text = (value: string) => `'${value.replaceAll("'", "''")}'`;

/** Runs SQL on the local database, whatever the caller did: the address is checked each time. */
function run(script: string): string[] {
  assertLocal(process.env);
  return sqlScript(script).split("\n").filter(Boolean);
}

/** The secret the rehearsal app is started with, so that what SQL changes shows at once. */
export const FLUSH_SECRET = "rehearsal-local-only";

async function showChanges(): Promise<void> {
  const outcome = await flushPublicCacheAndWait(`${LOCAL.app}/api/public-cache`, {
    "x-flush-secret": FLUSH_SECRET,
  });
  if (outcome.kind === "failed") throw new Error(`public cache not expired: ${outcome.reason}`);
}

/** 1. The admin role, given to an account that already signed up through the screens. */
export function makeAdmin(email: string): void {
  const [changed] = run(
    `with u as (
       update profiles set is_admin = true
       where id = (select id from auth.users where email = ${text(email)}) returning id
     ) select count(*) from u;`,
  );
  if (changed !== "1") throw new Error(`no player signed up as ${email}`);
}

const DEMO_FILES = ["supabase/preprod/demo.sql", "supabase/preprod/history.sql"];

const slugOf = (words: string) =>
  words
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

function athleteSql(athlete: Athlete): string {
  const name = `${athlete.firstName} ${athlete.lastName}`;
  const slug = slugOf(`repetition ${name} ${athlete.country}`);
  const records = (["pb", "sb"] as const).flatMap((kind) => {
    const mark = athlete[kind];
    const value = hundredths(mark);
    if (!mark || value === null) return [];
    // The app calls a personal best "pr".
    return [`(${text(kind === "pb" ? "pr" : "sb")}, ${text(mark)}, ${value / 100})`];
  });
  return `with a as (
      insert into athletes (slug, name, country_code, gender)
      values (${text(slug)}, ${text(name)}, ${text(athlete.country)}, ${text(athlete.gender)})
      on conflict (slug) do nothing returning id
    ), d as (
      insert into athlete_disciplines (athlete_id, discipline, is_primary)
      select id, ${text(athlete.discipline)}, true from a
    )
    insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, source)
    select a.id, ${text(athlete.discipline)}, r.kind, r.mark, r.value, 'admin'
    from a, (values ${records.join(", ")}) r (kind, mark, value);`;
}

/**
 * 2. The demo set of the pre-production (players, leagues, finished seasons), then the catalogue:
 * athletes, two of the same name, one known by a nickname, mixed relay teams. On an empty base,
 * #2919 and #2924 do not show. Loading it again adds nothing.
 */
export async function loadDemoSet(): Promise<void> {
  for (const file of DEMO_FILES) run(readFileSync(file, "utf8"));
  const teams = MIXED_TEAMS.map(
    ({ country, name }) => `
      insert into athletes (slug, name, country_code, gender, kind)
      select ${text(slugOf(`repetition relais ${name}`))}, ${text(name)}, ${text(country)}, 'X', 'team'
      where not exists (select 1 from athletes
                        where kind = 'team' and gender = 'X' and country_code = ${text(country)});`,
  );
  run(["begin;", ...CATALOGUE.map(athleteSql), ...teams, "commit;"].join("\n"));
  await showChanges();
}

export type TimeStep = { days?: number; minutes?: number };
export type Moved = { events: number; nextLock: string | null };

function read({ days = 0, minutes = 0 }: TimeStep): Required<TimeStep> {
  if (![days, minutes].every((n) => Number.isInteger(n) && n >= 0) || days + minutes === 0) {
    throw new Error("time only goes forward: a whole number of days or minutes, from 1");
  }
  return { days, minutes };
}

/**
 * SQL: a time, moved back by the step. Minutes alone are plain minutes: through the Paris clock, a
 * lock and a start on each side of the hour repeated at the end of October would swap (#3085).
 */
const movedBack = (time: string, { days, minutes }: Required<TimeStep>) =>
  days === 0
    ? `((${time}) - interval '${minutes} minutes')`
    : `(((${time}) at time zone 'Europe/Paris' - interval '${days} days') at time zone 'Europe/Paris'
      - interval '${minutes} minutes')`;

/** SQL: « going », the competitions that move, and by how many days their own days do. */
const goingTable = (step: Required<TimeStep>, which = "true") => {
  const shift = (edge: "min" | "max") =>
    `coalesce(${edge}(${movedBack("e.starts_at", step)} at time zone 'Europe/Paris')::date
                 - ${edge}(e.starts_at at time zone 'Europe/Paris')::date, -${step.days})`;
  return `
    create temp table going on commit drop as
      -- The days follow the events: the first day the first one, the last day the last one.
      select c.id, ${shift("min")} as first_shift, ${shift("max")} as last_shift
      from competitions c left join events e on e.competition_id = c.id
      where ${which} group by c.id;`;
};

/** SQL: how many events moved, and the next lock among them. */
const MOVED = `
    select count(*) || '|' || coalesce(to_char(min(lock_at) filter (where lock_at > now())
        at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI'), '')
      from events where competition_id in (select id from going);`;

/** Runs the move in one transaction, triggers off, and shows it in the app. */
async function move(script: string): Promise<Moved> {
  const lines = run(`begin;
    set local session_replication_role = 'replica';
    ${script}
    ${MOVED}
    commit;`);
  await showChanges();
  const [events, nextLock] = lines.at(-1)!.split("|");
  return { events: Number(events), nextLock: nextLock || null };
}

/**
 * 3. Time passes: every time of these competitions moves back by the same step, so that they are
 * that much closer (or further in the past), their locks still as long before each start. Days are
 * Paris days (an evening keeps its hours across a change of clocks), minutes are plain minutes.
 *
 * Nothing else changes. The triggers are off for this one transaction, because they read such a
 * change as an admin typing a new time: a lock moved into the past would be noted as typed too
 * late, a published game would keep its old lock.
 *
 * What the players did keeps its real hour. So a lock must not land before a player joined a
 * league that counts the competition: the app would rightly say they joined after the final, and
 * its points would leave the league. Such a step is refused, with the longest one that works.
 */
export async function advance(
  slugs: string[],
  step: TimeStep,
  { acceptLateMembers = false }: { acceptLateMembers?: boolean } = {},
): Promise<Moved> {
  const by = read(step);
  const list = slugs.map(text).join(", ");
  const known = run(`select slug from competitions where slug in (${list});`);
  const unknown = slugs.filter((slug) => !known.includes(slug));
  if (slugs.length === 0 || unknown.length > 0) {
    throw new Error(`unknown competition: ${unknown.join(", ") || "none given"}`);
  }

  const back = (time: string) => movedBack(time, by);
  if (!acceptLateMembers) {
    const [late] = run(`
      select count(distinct (m.league_id, m.user_id)) || '|' ||
             floor(min(extract(epoch from e.lock_at - m.joined_at)) / 60)
      from competitions c
      join events e on e.competition_id = c.id
      join league_competitions lc on lc.competition_id = c.id
      join league_members m on m.league_id = lc.league_id
      where c.slug in (${list}) and e.lock_at >= m.joined_at and ${back("e.lock_at")} < m.joined_at
      having count(*) > 0;`);
    if (late) {
      const [members, longest] = late.split("|");
      throw new Error(
        `${members} player(s) would have joined their league after a lock, and lose its points there. ` +
          `Longest step now: ${longest} min. To go on anyway: --late-members-ok, and say it in the journal.`,
      );
    }
  }

  return move(`${goingTable(by, `c.slug in (${list})`)}
    update events set starts_at = ${back("starts_at")}, lock_at = ${back("lock_at")},
      lock_typed_at = ${back("lock_typed_at")}
      where competition_id in (select id from going);
    update competitions c set starts_on = c.starts_on + g.first_shift,
      ends_on = greatest(c.ends_on + g.last_shift, c.starts_on + g.first_shift),
      first_lock_at = ${back("first_lock_at")}
      from going g where g.id = c.id;
    update express_evenings set lock_at = ${back("lock_at")}
      where competition_id in (select id from going);
    update pentathlons p set opens_on = p.opens_on + g.first_shift, locked_at = ${back("p.locked_at")}
      from going g where g.id = p.competition_id;
    update national_team_games n set opens_on = n.opens_on + g.first_shift,
      lock_at = ${back("n.lock_at")}, chosen_lock_at = ${back("n.chosen_lock_at")}
      from going g where g.id = n.competition_id;
    update national_team_selections s set announced_on = s.announced_on + g.first_shift,
      next_on = s.next_on + g.first_shift
      from going g where g.id = s.competition_id;`);
}

/** The times that belong to this machine, not to the game: they stay. */
const MACHINE_TABLES = ["job_runs", "push_open_misses"];

/**
 * The days of the game, and how each moves; the times (`timestamptz`) are found by themselves. A
 * new `date` column goes here or in FACT_DAYS: rehearsal/database.test.ts asks for it.
 */
export const GAME_DAYS: Record<string, string> = {
  "competitions.starts_on": "starts_on + (select first_shift from going g where g.id = t.id)",
  "competitions.ends_on": `(select greatest(t.ends_on + g.last_shift, t.starts_on + g.first_shift)
    from going g where g.id = t.id)`,
  ...Object.fromEntries(
    [
      "pentathlons.opens_on",
      "national_team_games.opens_on",
      "national_team_selections.announced_on",
      "national_team_selections.next_on",
    ].map((column) => [
      column,
      `${column.split(".")[1]} + (select first_shift from going g where g.id = t.competition_id)`,
    ]),
  ),
  "game_moments.day": "day + today_shift",
  "race_history_meetings.held_on": "held_on + today_shift",
  "reminder_log.evening": "evening + today_shift",
};
/** Days of the real world: a birth, a record, an anniversary told in « Le saviez-vous ? ». */
export const FACT_DAYS = [
  "athlete_record_gaps.record_date",
  "athlete_records.record_date",
  "athlete_wikidata_candidates.birth_date",
  "athletes.birth_date",
  "discipline_records.updated_on",
  "fun_facts.starts_on",
  "fun_facts.ends_on",
];
/** One line a day: moved far ahead first, or a day would land on the one before, not moved yet. */
const ONE_A_DAY = ["reminder_log.evening", "race_history_meetings.held_on"];
const FAR = 10_000;

/**
 * 3 bis. Time passes for the whole game: every time of every table moves back by the same step, in
 * one transaction (competitions, predictions, leagues and who joined when, accounts, Manager,
 * messages). Order and gaps stay true, so this step can cross locks, days and months: nobody's
 * points change, and a league still counts what it counted.
 *
 * Two things do not follow. A season already written (a trophy, a frozen ranking) keeps its year,
 * so `seasonsChanged` says how many competitions crossed the start of a season. And the hour of
 * this machine is still the real one: a step in minutes changes the hours the app shows.
 */
export async function advanceAll(step: TimeStep): Promise<Moved & { seasonsChanged: number }> {
  const by = read(step);
  const seasons = () =>
    run(`select id || ' ' || season_of(ends_on) from competitions order by id;`);
  const before = seasons();
  const dayRows = Object.entries(GAME_DAYS).map(([column, sql]) => {
    const [table, name] = column.split(".") as [string, string];
    const from = ONE_A_DAY.includes(column) ? `${sql} - ${FAR}` : sql;
    return `(${text(table)}, ${text(name)}, ${text(from)})`;
  });
  const moved = await move(`${goingTable(by)}
    create function pg_temp.back(timestamptz) returns timestamptz language sql stable
      as $back$ select ${movedBack("$1", by)} $back$;
    ${ONE_A_DAY.map((column) => {
      const [table, name] = column.split(".");
      return `update ${table} set ${name} = ${name} + ${FAR};`;
    }).join("\n    ")}
    do $all$
    declare
      -- What « today » loses: the days between now and now once the step has passed.
      today_shift constant int := (now() at time zone 'Europe/Paris')::date
        - (((now() at time zone 'Europe/Paris' + interval '${by.days} days')
            at time zone 'Europe/Paris' + interval '${by.minutes} minutes')
           at time zone 'Europe/Paris')::date;
      one record;
    begin
      for one in
        with columns as (
          select c.table_schema, c.table_name, c.column_name,
                 format('pg_temp.back(t.%I)', c.column_name) as moved
          from information_schema.columns c
          join information_schema.tables b using (table_schema, table_name)
          where b.table_type = 'BASE TABLE' and c.table_schema in ('public', 'private')
            and c.data_type = 'timestamp with time zone'
            and c.table_name not in (${MACHINE_TABLES.map(text).join(", ")})
          union all
          select 'public', d.table_name, d.column_name,
                 replace(d.moved, 'today_shift', today_shift::text)
          from (values ${dayRows.join(", ")}) d (table_name, column_name, moved)
        )
        select table_schema, table_name,
               string_agg(format('%I = %s', column_name, moved), ', ') as changes
        from columns group by 1, 2
      loop
        execute format('update %I.%I t set %s', one.table_schema, one.table_name, one.changes);
      end loop;
    end $all$;
    update auth.users set created_at = pg_temp.back(created_at);`);
  const after = seasons();
  return { ...moved, seasonsChanged: before.filter((line) => !after.includes(line)).length };
}
