import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { getEveningStory } from "@/application/evening-story";
import { EVENINGS_PAST_DAYS } from "@/domain/admin-evenings";
import type { EveningStory } from "@/domain/evening-story";

import { sqlScript } from "./contract/database";
import { createSupabaseEveningStoryReader } from "./index";

// The pre-production demo set (#694), loaded at every deploy: a second load adds nothing. Both
// loads run in one transaction that is rolled back, so the other tests never see the set.
const demo = readFileSync("supabase/preprod/demo.sql", "utf8");
const body = demo.replace(/^begin;$/m, "").replace(/^commit;$/m, "");

const demoPlayer = "'00000000-0000-4000-9000-%'";
const counts = `select json_build_object(
  'players', (select count(*) from profiles where id::text like ${demoPlayer}),
  'leagues', (select count(*) from leagues where owner_id::text like ${demoPlayer}),
  'leagueMembers', (select count(*) from league_members m join leagues l on l.id = m.league_id
                    where l.owner_id::text like ${demoPlayer}),
  'predictions', (select count(*) from predictions where user_id::text like ${demoPlayer}),
  'points', (select count(*) from score_events where user_id::text like ${demoPlayer}),
  'competitions', (select count(*) from competitions where slug like 'demo-%'),
  'athletes', (select count(*) from athletes where slug like 'demo-%'),
  'records', (select count(*) from athlete_records r join athletes a on a.id = r.athlete_id
              where a.slug like 'demo-%'),
  'results', (select count(*) from results r join events e on e.id = r.event_id
              join competitions c on c.id = e.competition_id where c.slug like 'demo-%'),
  'managerLeagues', (select count(*) from manager_leagues where owner_id::text like ${demoPlayer}),
  'managerAwards', (select count(*) from manager_awards w join manager_leagues l on l.id = w.league_id
                    where l.owner_id::text like ${demoPlayer}),
  'matchdays', (select count(*) from manager_matchdays d join manager_leagues l on l.id = d.league_id
                where l.owner_id::text like ${demoPlayer} and d.competition_id is not null),
  'managerScores', (select count(*) from manager_scores s join manager_leagues l on l.id = s.league_id
                    where l.owner_id::text like ${demoPlayer}),
  'leaguePredictions', (select count(*) from league_predictions
                        where user_id::text like ${demoPlayer})
)::text;`;

// The states of the test accounts (#944): demo-21 Nouveau, demo-22 Mercato, demo-23 Direct,
// demo-24 Joker.
const tester = (n: number) => `'00000000-0000-4000-9000-${String(n).padStart(12, "0")}'::uuid`;
const states = `select json_build_object(
  'nouveauProfile', exists (select 1 from profiles where id = ${tester(21)} and pseudo = 'Démo Nouveau'
                            and club_id is null and not is_admin),
  'nouveauPredictions', (select count(*) from predictions where user_id = ${tester(21)}),
  'nouveauLeagues', (select count(*) from league_members where user_id = ${tester(21)})
                    + (select count(*) from manager_members where user_id = ${tester(21)}),
  'mercatoRoundUnderWay', exists (
    select 1 from manager_members m
    join manager_leagues l on l.id = m.league_id
    cross join lateral private.manager_open_round(l.id) o
    where m.user_id = ${tester(22)} and l.mercato_opened_at <= now() and l.mercato_closed_at is null
      and o.ends_at > now()),
  'directDuelUnderWay', exists (
    select 1 from manager_fixtures f
    join manager_matchdays d using (league_id, round)
    join manager_scores s on s.league_id = f.league_id and s.competition_id = d.competition_id
                         and s.user_id = ${tester(23)}
    where ${tester(23)} in (f.home_id, f.away_id) and s.total > 0
      and exists (select 1 from events e join results r on r.event_id = e.id
                  where e.competition_id = d.competition_id)
      and exists (select 1 from events e where e.competition_id = d.competition_id
                  and e.starts_at > now())),
  'directLockedWithFriends', exists (
    select 1 from predictions p
    join events e on e.id = p.event_id
    where p.user_id = ${tester(23)} and e.lock_at <= now()
      and not exists (select 1 from results r where r.event_id = e.id)
      and exists (select 1 from predictions f
                  join league_members a on a.user_id = f.user_id
                  join league_members b on b.league_id = a.league_id and b.user_id = ${tester(23)}
                  where f.event_id = e.id and f.user_id <> ${tester(23)})),
  'jokerPoints', (select coalesce(sum(points), 0) from score_events where user_id = ${tester(24)}),
  'jokerBadges', (select count(*) from user_badges where user_id = ${tester(24)}),
  'jokerOnLive', exists (select 1 from league_joker_plays j join events e on e.id = j.event_id
                         join competitions c on c.id = e.competition_id
                         where j.user_id = ${tester(24)} and j.kind = 'double' and c.status = 'live'),
  'testerAdmins', (select count(*) from profiles
                   where id in (${[21, 22, 23, 24].map(tester).join(", ")}) and is_admin)
)::text;`;

type Counts = Record<string, number | boolean>;

function loadTwice(): [Counts, Counts, Counts, Counts] {
  const output = sqlScript(
    `begin;\n${body}\n${counts}\n${states}\n${body}\n${counts}\n${states}\nrollback;\n`,
  );
  const [first, firstStates, second, secondStates] = output
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line) as Counts);
  return [first!, second!, firstStates!, secondStates!];
}

// The evening the « Stories » images show in pre-production (#2894): the finished competition, read
// by an admin after two loads, through the rules of production.
const storySlug = "demo-meeting-rabat";
const storyDay = `(select min(private.game_day(e.starts_at)) from events e
  join competitions c on c.id = e.competition_id where c.slug = '${storySlug}')`;
const readStory = `
  update profiles set is_admin = true where id = ${tester(1)};
  select set_config('request.jwt.claims',
    json_build_object('sub', ${tester(1)}, 'role', 'authenticated', 'aal', 'aal2')::text, true) is null;
  select json_build_object(
    'daysAgo', private.game_day(now()) - ${storyDay},
    'counting', (select count(*) from auth.users u where u.id::text like ${demoPlayer}
                 and u.email like '%@players.example'),
    'otherDomains', (select count(*) from auth.users u where u.id::text like ${demoPlayer}
                     and u.email not like '%@players.example' and u.email not like '%@example.test'),
    'evening', admin_evening_story('${storySlug}', ${storyDay}))::text;`;

async function demoStory() {
  const output = sqlScript(`begin;\n${body}\n${body}\n${readStory}\nrollback;\n`);
  const { evening, ...facts } = JSON.parse(
    output.split("\n").find((line) => line.startsWith("{"))!,
  ) as { daysAgo: number; counting: number; otherDomains: number; evening: unknown };
  const client = { rpc: async () => ({ data: evening, error: null }) };
  const story: EveningStory = await getEveningStory({
    story: createSupabaseEveningStoryReader(client as never),
  }).execute({ competitionSlug: storySlug, day: "" });
  return { ...facts, story };
}

// The pre-production history (#1400), loaded after the demo set: a second load adds nothing.
// `rowsWritten` counts the writes of this transaction only. The size of the tables cannot tell: it
// also grows with the rows the other test files commit between the two loads.
const history = readFileSync("supabase/preprod/history.sql", "utf8");
const historyBody = history.replace(/^begin;$/m, "").replace(/^commit;$/m, "");

// Test athletes left in pre-production, priced and with a discipline of the set: neither script may
// pick one (#2400). A prediction or a result needs an entry, so the entries tell for them all.
const testAthletes = `
  with a as (
    insert into athletes (slug, name, country_code, gender, manager_price) values
      ('e2e-demo-f-100m-1', 'Oubliée Une', 'FRA', 'F', 10),
      ('e2e-left-0-240000', 'Oubliée Deux', 'FRA', 'F', 9),
      ('result-0-240000', 'Oubliée Trois', 'FRA', 'F', 8)
    returning id
  )
  insert into athlete_disciplines (athlete_id, discipline, is_primary) select id, '100 m', true from a;`;
const testAthleteIds = `(select id from athletes
  where slug in ('e2e-demo-f-100m-1', 'e2e-left-0-240000', 'result-0-240000'))`;

const histPlayer = "'00000000-0000-4000-9c00-%'";
const historyCounts = `select json_build_object(
  'players', (select count(*) from profiles where id::text like ${histPlayer}),
  'clubs', (select count(*) from clubs where id::text like '00000000-0000-4000-9d00-%'),
  'leagues', (select count(*) from leagues where id::text like '00000000-0000-4000-9e00-%'),
  'closedLeagues', (select count(*) from leagues
                    where id::text like '00000000-0000-4000-9e00-%' and closed_at is not null),
  'members', (select count(*) from league_members
              where league_id::text like '00000000-0000-4000-9e00-%'),
  'competitions', (select count(*) from competitions where slug like 'hist-%'),
  'events', (select count(*) from events e join competitions c on c.id = e.competition_id
             where c.slug like 'hist-%'),
  'results', (select count(*) from results r join events e on e.id = r.event_id
              join competitions c on c.id = e.competition_id where c.slug like 'hist-%'),
  'predictions', (select count(*) from predictions where user_id::text like ${histPlayer}),
  'points', (select count(*) from score_events where user_id::text like ${histPlayer}),
  'leaguePredictions', (select count(*) from league_predictions
                        where league_id::text like '00000000-0000-4000-9e00-%'),
  'frozenRankings', (select count(*) from league_season_rankings
                     where league_id::text like '00000000-0000-4000-9e00-%'),
  'currentSeasonRows', (select count(*) from competitions c
                        where c.slug like 'hist-%'
                          and season_of(c.ends_on) >= season_of((now() at time zone 'Europe/Paris')::date)),
  'testAthletesPicked', (select count(*) from entries where athlete_id in ${testAthleteIds})
                        + (select count(*) from manager_awards where athlete_id in ${testAthleteIds}),
  'rowsWritten', (select sum(n_tup_ins + n_tup_upd + n_tup_del) from pg_stat_xact_user_tables
                  where schemaname = 'public'),
  'bytes', (select sum(pg_total_relation_size(c.oid)) from pg_class c
            join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r')
)::text;`;

type HistoryCounts = Record<string, number>;

function loadHistoryTwice(): { first: HistoryCounts; second: HistoryCounts; seconds: number } {
  const started = Date.now();
  const output = sqlScript(
    `begin;\n${testAthletes}\n${body}\n${historyBody}\n${historyCounts}\n${historyBody}\n${historyCounts}\nrollback;\n`,
  );
  const seconds = (Date.now() - started) / 1000;
  const [first, second] = output
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line) as HistoryCounts);
  return { first: first!, second: second!, seconds };
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  describe("pre-production demo set", () => {
    it("gives the same players, leagues and predictions when it is loaded twice", () => {
      const [first, second] = loadTwice();

      expect(second).toEqual(first);
      expect(first).toMatchObject({
        players: 64,
        leagues: 3,
        competitions: 6,
        athletes: 60,
        records: 120,
        managerLeagues: 3,
        managerAwards: 96,
        matchdays: 11,
        managerScores: 8,
      });
      expect(first.predictions).toBeGreaterThan(500);
      expect(first.points).toBeGreaterThan(0);
      // The demo predictions count in the demo leagues (#1068).
      expect(first.leaguePredictions).toBeGreaterThan(0);
      expect(first.results).toBeGreaterThan(0);
    });

    it("keeps each test account in the state it is named after, load after load", () => {
      const [, , first, second] = loadTwice();

      for (const states of [first, second]) {
        expect(states).toEqual({
          nouveauProfile: true,
          nouveauPredictions: 0,
          nouveauLeagues: 0,
          mercatoRoundUnderWay: true,
          directDuelUnderWay: true,
          directLockedWithFriends: true,
          jokerPoints: expect.any(Number) as number,
          jokerBadges: 1,
          jokerOnLive: true,
          testerAdmins: 0,
        });
        expect(states.jokerPoints).toBeGreaterThan(0);
      }
    });

    it("has a recent evening whose four story images are ready, load after load", async () => {
      const { daysAgo, counting, otherDomains, story } = await demoStory();

      expect({ counting, otherDomains }).toEqual({ counting: 40, otherDomains: 0 });
      // The evenings page of the back-office goes a week back.
      expect(daysAgo).toBeGreaterThan(0);
      expect(daysAgo).toBeLessThan(EVENINGS_PAST_DAYS);
      expect(story.recap).toMatchObject({ ready: true, players: 40, finals: 12 });
      expect(story.finals.every((f) => f.playersPodium.ready && f.officialPodium.ready)).toBe(true);
      expect(story.finals.filter((f) => f.challenge.ready)).toHaveLength(1);
      expect(Object.values(story.proposed)).not.toContain(null);
    });
  });
  describe("pre-production history", () => {
    it("adds nothing when it is loaded a second time, and stays fast and small", () => {
      const { first, second, seconds } = loadHistoryTwice();
      const { bytes: firstBytes, ...firstRows } = first;

      expect(second).toEqual({ ...firstRows, bytes: expect.any(Number) as number });
      expect(firstRows).toMatchObject({
        players: 300,
        clubs: 12,
        leagues: 30,
        closedLeagues: 6,
        competitions: 8,
        events: 48,
        currentSeasonRows: 0,
        testAthletesPicked: 0,
      });
      expect(firstRows.rowsWritten).toBeGreaterThan(0);
      expect(firstRows.predictions).toBeGreaterThan(5000);
      expect(firstRows.points).toBe(firstRows.predictions);
      expect(firstRows.frozenRankings).toBe(12);
      // Both loads (demo set included) in under 30 s; the whole database stays under 50 MB.
      expect(seconds).toBeLessThan(30);
      expect(firstBytes!).toBeLessThan(50 * 1024 * 1024);
      console.log(`history: ${seconds.toFixed(1)} s, ${(firstBytes! / 1048576).toFixed(1)} MB`);
    });
  });
} else {
  describe("pre-production demo set", () => {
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
