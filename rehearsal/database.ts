// The only file of the rehearsals that writes in the database, and only on the local one
// (rehearsal/local-only.ts). Prince's rule (#2928): everything else goes through the screens. The
// three writes allowed, and nothing more:
//   1. makeAdmin     gives the admin role, which no screen gives (docs/SETUP.md);
//   2. loadDemoSet   loads the demo set and the catalogue known before the meeting;
//   3. advance       lets time pass, by moving every time of a competition back together.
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
  const { days = 0, minutes = 0 } = step;
  if (![days, minutes].every((n) => Number.isInteger(n) && n >= 0) || days + minutes === 0) {
    throw new Error("time only goes forward: a whole number of days or minutes, from 1");
  }
  const list = slugs.map(text).join(", ");
  const known = run(`select slug from competitions where slug in (${list});`);
  const unknown = slugs.filter((slug) => !known.includes(slug));
  if (slugs.length === 0 || unknown.length > 0) {
    throw new Error(`unknown competition: ${unknown.join(", ") || "none given"}`);
  }

  const back = (time: string) =>
    `(((${time}) at time zone 'Europe/Paris' - interval '${days} days') at time zone 'Europe/Paris'
      - interval '${minutes} minutes')`;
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

  const moved = run(`
    begin;
    set local session_replication_role = 'replica';
    create temp table going on commit drop as
      select c.id,
        -- The days follow the events: the first day the first one, the last day the last one.
        coalesce(min(${back("e.starts_at")} at time zone 'Europe/Paris')::date
                 - min(e.starts_at at time zone 'Europe/Paris')::date, -${days}) as first_shift,
        coalesce(max(${back("e.starts_at")} at time zone 'Europe/Paris')::date
                 - max(e.starts_at at time zone 'Europe/Paris')::date, -${days}) as last_shift
      from competitions c left join events e on e.competition_id = c.id
      where c.slug in (${list}) group by c.id;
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
      from going g where g.id = s.competition_id;
    select count(*) || '|' || coalesce(to_char(min(lock_at) filter (where lock_at > now())
        at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI'), '')
      from events where competition_id in (select id from going);
    commit;`);
  await showChanges();
  const [events, nextLock] = moved.at(-1)!.split("|");
  return { events: Number(events), nextLock: nextLock || null };
}
