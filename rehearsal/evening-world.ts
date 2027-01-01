// What a full evening (rehearsal/evening.ts, #2369) writes in the database without going through
// the API, on the local one only: the invented players, athletes and finals, the hour of the locks,
// and their removal. What the players and the admin do goes through the API, with their session.
// Everything made here starts with « charge2369 » or « Charge », and is deleted at the end.
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";

import { DATABASE_CONTAINER } from "../src/infra/contract/database";
import { assertLocal } from "./local-only";

/** Runs SQL in the local database without holding up the players; the rows, « | » between columns. */
export async function psql(script: string): Promise<string[][]> {
  assertLocal(process.env);
  return new Promise((resolve, reject) => {
    const args = ["exec", "-i", DATABASE_CONTAINER, "psql", "-U", "postgres", "-tA", "-q"];
    const child = spawn("docker", [...args, "-v", "ON_ERROR_STOP=1", "-f", "-"]);
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(Buffer.concat(err).toString().trim()));
      const lines = Buffer.concat(out).toString().split("\n").filter(Boolean);
      resolve(lines.map((line) => line.split("|")));
    });
    child.stdin.end(script);
  });
}

const id = (group: string, n: number) =>
  `c2369000-0000-4000-${group}-${String(n).padStart(12, "0")}`;
export const playerId = (n: number) => id("8000", n);
export const athleteId = (n: number) => id("8a00", n);
export const eventId = (players: number, n: number) => id("8e00", players * 10 + n);
export const mercatoId = (n: number) => id("8f00", n);
/** Same width for all: the order of the pseudos is the order of the numbers. */
export const pseudoOf = (n: number) => `Charge ${String(n).padStart(5, "0")}`;

/** The player 0 runs the back-office. */
export const ADMIN = 0;
export const CLUBS = 60;
export const ATHLETES = 2000;
const MEETINGS = 250;
/** Athletes on each start list, and how many of them have odds. */
export const ENTERED = 12;
export const OFFERED = 8;
export const ODDS = [1.5, 2, 3, 4, 6, 8, 12, 20] as const;
export const OTHER_ODDS = 5;

/** The finals of an evening, in the order of their locks. The first one is run before the others. */
export const FINALS = [
  { discipline: "100 m", gender: "F", best: 1080, gap: 5 },
  { discipline: "100 m", gender: "M", best: 985, gap: 5 },
  { discipline: "200 m", gender: "F", best: 2190, gap: 8 },
  { discipline: "Saut en longueur", gender: "M", best: 840, gap: -7 },
] as const;
/** The athletes of a final, the favourite first; every fourth one is French. */
export const startList = (n: number) =>
  Array.from({ length: ENTERED }, (_, i) => athleteId(1 + n * ENTERED + i));
export const isFrench = (index: number) => index % 4 === 1;

/** The last seconds a session is valid for: longer than any evening. */
const SESSION_SECONDS = 6 * 3600;
/** The secret every local Supabase is started with (documented default, see ci/supabase-env.sh). */
const LOCAL_SECRET = "super-secret-jwt-token-with-at-least-32-characters-long";

/** The session of a player, signed here: a thousand sign-ins by e-mail would test the mailbox. */
export function sessionOf(n: number): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({
    sub: playerId(n),
    role: "authenticated",
    aud: "authenticated",
    aal: n === ADMIN ? "aal2" : "aal1",
    iat: now,
    exp: now + SESSION_SECONDS,
  })}`;
  return `${body}.${createHmac("sha256", LOCAL_SECRET).update(body).digest("base64url")}`;
}

/** The club a player starts in: a few big ones, many small ones, some under the minimum; or none. */
export function firstClub(n: number): number | null {
  if (n % 5 === 0) return null;
  return 1 + Math.floor(CLUBS * (((n * 7919) % 1000) / 1000) ** 2);
}
export const clubId = (n: number) => id("8c00", n);
export const clubName = (n: number) => `Charge Club ${n}`;

/** The players, once for the whole run, with the clubs and a catalogue the size of a real one. */
export async function createWorld(players: number): Promise<void> {
  const clubs = Array.from({ length: players }, (_, i) => i + 1).flatMap((n) => {
    const club = firstClub(n);
    return club === null ? [] : [`('${playerId(n)}'::uuid, '${clubId(club)}'::uuid)`];
  });
  await psql(`begin;
    insert into auth.users (id, email)
    select ('c2369000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'charge2369-' || n || '@example.test'
    from generate_series(0, ${players}) n;
    insert into profiles (id, pseudo, age_confirmed_at, is_admin)
    select ('c2369000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
           'Charge ' || lpad(n::text, 5, '0'), now(), n = ${ADMIN}
    from generate_series(0, ${players}) n;
    insert into clubs (id, name, city, source, validated)
    select ('c2369000-0000-4000-8c00-' || lpad(n::text, 12, '0'))::uuid, 'Charge Club ' || n, 'Lyon', 'admin', true
    from generate_series(1, ${CLUBS}) n;
    update profiles p set club_id = c.club from (values ${clubs.join(", ")}) c(player, club)
    where p.id = c.player;

    insert into athletes (id, slug, name, country_code, gender, manager_price)
    select ('c2369000-0000-4000-8a00-' || lpad(n::text, 12, '0'))::uuid, 'charge2369-' || n,
           'Charge Athlète ' || n, case when (n - 1) % ${ENTERED} % 4 = 1 then 'FRA' else 'USA' end,
           case when n % 2 = 0 then 'F' else 'M' end, 5 + n % 16
    from generate_series(1, ${ATHLETES}) n;
    insert into athlete_disciplines (athlete_id, discipline, is_primary)
    select ('c2369000-0000-4000-8a00-' || lpad(n::text, 12, '0'))::uuid,
           (array['100 m', '1500 m', 'Saut en longueur'])[1 + n % 3], true
    from generate_series(1, ${ATHLETES}) n;
    insert into race_history_meetings (id, name, held_on, race_level, source_kind)
    select ('c2369000-0000-4000-8b00-' || lpad(n::text, 12, '0'))::uuid, 'Charge Meeting ' || n,
           current_date - 2 * n, (array['diamond_league', 'championship', 'tour_gold'])[1 + n % 3], 'results'
    from generate_series(1, ${MEETINGS}) n;
    insert into race_history_entries (meeting_id, athlete_id, event)
    select ('c2369000-0000-4000-8b00-' || lpad(m::text, 12, '0'))::uuid,
           ('c2369000-0000-4000-8a00-' || lpad((1 + (m * 37 + k * 11) % ${ATHLETES})::text, 12, '0'))::uuid, '100m'
    from generate_series(1, ${MEETINGS}) m, generate_series(1, 40) k on conflict do nothing;
    commit;
    analyze profiles; analyze athletes; analyze athlete_disciplines; analyze race_history_meetings;
    analyze race_history_entries;`);
}

export const competitionSlug = (players: number) => `charge2369-${players}`;

/** The competition of a step: four finals with odds, still a day away. */
export async function createCompetition(players: number): Promise<void> {
  const slug = competitionSlug(players);
  const finals = FINALS.map(({ discipline, gender }, n) => {
    const event = eventId(players, n);
    const list = startList(n);
    return `
      insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
      select '${event}', id, '${slug}-${n + 1}', '${discipline}', '${gender}',
             now() + interval '1 day', now() + interval '1 day' from competitions where slug = '${slug}';
      insert into entries (event_id, athlete_id)
      values ${list.map((athlete) => `('${event}', '${athlete}')`).join(", ")};
      insert into event_odds (event_id, athlete_id, odds)
      values ${ODDS.map((odds, i) => `('${event}', '${list[i]}', ${odds})`).join(", ")},
             ('${event}', null, ${OTHER_ODDS});`;
  });
  await psql(`begin;
    insert into competitions (slug, name, starts_on, ends_on, odds_enabled)
    select '${slug}', 'Charge ${players} joueurs', d, d + 1, true
    from (select (now() at time zone 'Europe/Paris')::date as d) today;
    ${finals.join("\n")}
    commit;`);
}

/** Brings the start, and so the lock, of these finals to a given hour. */
export async function lockFinals(players: number, finals: number[], at: Date): Promise<void> {
  const ids = finals.map((n) => `'${eventId(players, n)}'`).join(", ");
  await psql(`update events set starts_at = '${at.toISOString()}', lock_at = '${at.toISOString()}'
    where id in (${ids});`);
}

/** Players in a Manager league: the most the game allows. */
export const MERCATO_PLAYERS = 10;
export const mercatoOf = (player: number) => Math.ceil(player / MERCATO_PLAYERS);

/** The Manager leagues of a step, full, before their mercato opens. */
export async function createMercatos(players: number): Promise<void> {
  await psql(`begin;
    insert into competitions (slug, name, starts_on, ends_on)
    select '${competitionSlug(players)}-journee-' || n, 'Charge journée ' || n,
           current_date + 20 + 7 * n, current_date + 20 + 7 * n from generate_series(1, 6) n;
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, slug || '-100m', '100 m', 'F', starts_on + interval '18 hours', starts_on + interval '18 hours'
    from competitions where slug like '${competitionSlug(players)}-journee-%';
    insert into manager_leagues (id, name, owner_id, rules, competition_ids, player_target)
    select ('c2369000-0000-4000-8f00-' || lpad(n::text, 12, '0'))::uuid, 'Charge Mercato ' || n,
           ('c2369000-0000-4000-8000-' || lpad((n * ${MERCATO_PLAYERS})::text, 12, '0'))::uuid,
           (select rules from manager_rules),
           (select array_agg(id order by starts_on) from competitions
            where slug like '${competitionSlug(players)}-journee-%'), ${MERCATO_PLAYERS}
    from generate_series(1, ${Math.floor(players / MERCATO_PLAYERS)}) n;
    insert into manager_members (league_id, user_id, joined_at)
    select ('c2369000-0000-4000-8f00-' || lpad(ceil(n / ${MERCATO_PLAYERS}.0)::int::text, 12, '0'))::uuid,
           ('c2369000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, now() - interval '3 days'
    from generate_series(1, ${players}) n;
    commit;`);
}

/** Opens every mercato as if two days ago, so that its first round ends at this hour. */
export async function openMercatos(firstRoundEnds: Date): Promise<void> {
  await psql(`update manager_leagues
    set mercato_opened_at = '${firstRoundEnds.toISOString()}'::timestamptz
      - make_interval(hours => (rules -> 'rounds' ->> 'firstHours')::int)
    where name like 'Charge Mercato %';`);
}

/** Forgets a step: the next one starts without its leagues and points. */
export async function deleteStep(): Promise<void> {
  await psql(`delete from manager_leagues where name like 'Charge Mercato %';
    delete from leagues where name like 'Charge Ligue %';
    delete from competitions where slug like 'charge2369-%';`);
}

/** Everything this tool made, a run cut short included. Players by pseudo, in one table at a time. */
export async function deleteWorld(): Promise<void> {
  await deleteStep();
  await psql(`delete from profiles where pseudo like 'Charge %';
    delete from auth.users where email like 'charge2369-%';
    delete from clubs where name like 'Charge Club %';
    delete from race_history_meetings where name like 'Charge Meeting %';
    delete from athletes where slug like 'charge2369-%';`);
}
