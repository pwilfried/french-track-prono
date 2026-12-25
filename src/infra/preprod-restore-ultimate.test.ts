import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { sqlScript } from "./contract/database";

// After an e2e run against pre-production (#1218), the Ultimate Championship goes back to its
// state in the seed: ci/preprod/restore-ultimate.sql, then supabase/seed.sql (e2e/teardown.ts).
// Everything runs in one transaction that is rolled back.
const inTransaction = (file: string) =>
  readFileSync(file, "utf8")
    .replace(/^begin;$/m, "")
    .replace(/^commit;$/m, "");
const open = inTransaction("supabase/dev/open_events.sql");
// The seed's temporary tables are dropped at commit only: dropped by hand between two loads.
const restore = `${inTransaction("ci/preprod/restore-ultimate.sql")}
${inTransaction("supabase/seed.sql")}
drop table _seed_results, _seed_clubs, _seed_club_copies;`;

const ultimate = "(select id from competitions where slug = 'ultimate-championship-2026')";
// The player whose predictions are followed: other test files add theirs to the table in parallel.
const player = "00000000-0000-4000-9559-000000000001";
const utc = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"')`;
const state = `select json_build_object(
  'competition', (select json_build_object('startsOn', starts_on, 'endsOn', ends_on, 'status', status)
                  from competitions where slug = 'ultimate-championship-2026'),
  'events', (select json_agg(json_build_object('slug', slug, 'startsAt', ${utc("starts_at")}, 'lockAt', ${utc("lock_at")},
                                               'status', status) order by slug)
             from events where competition_id = ${ultimate}),
  'results', (select json_agg(json_build_object('event', e.slug, 'athlete', a.slug, 'rank', r.rank,
                                                'mark', r.mark) order by e.slug, r.rank, a.slug)
              from results r join events e on e.id = r.event_id join athletes a on a.id = r.athlete_id
              where e.competition_id = ${ultimate}),
  'sheets', (select count(*) from event_performances p join events e on e.id = p.event_id
             where e.competition_id = ${ultimate}),
  'points', (select count(*) from score_events where competition_id = ${ultimate}
             and source = 'prediction'),
  'predictions', (select json_agg(json_build_object('id', id, 'podium', array[p1, p2, p3]) order by id)
                  from predictions where user_id = '${player}')
)::text;`;

type State = {
  competition: { startsOn: string; endsOn: string; status: string };
  events: { slug: string; startsAt: string; lockAt: string; status: string }[];
  results: { event: string; athlete: string; rank: number; mark: string }[];
  sheets: number;
  points: number;
  predictions: { id: string; podium: string[] }[];
};

function afterRun(): [State, State, State] {
  const output = sqlScript(`begin;
    -- given the competition opened before a run, a player's prediction on each event still open,
    -- then a result and a results sheet entered by a test
    ${open}
    insert into auth.users (id, email) values ('${player}', 'restore-ultimate@example.test');
    insert into profiles (id, pseudo, age_confirmed_at)
    values ('${player}', 'Restore ultimate', now());
    insert into predictions (user_id, event_id, p1, p2, p3)
    select '${player}', event_id, podium[1], podium[2], podium[3]
    from (select en.event_id, array_agg(en.athlete_id order by en.athlete_id) as podium
          from entries en join events e on e.id = en.event_id
          where e.competition_id = ${ultimate} and e.lock_at > now()
          group by en.event_id) starts
    where cardinality(podium) >= 3;
    insert into entries (event_id, athlete_id)
    select e.id, a.id from events e, athletes a
    where e.competition_id = ${ultimate} and e.slug = 'f-200m' and a.slug = 'julien-alfred'
    on conflict do nothing;
    insert into event_performances (event_id, athlete_id, place, mark)
    select e.id, a.id, 1, '21.99' from events e, athletes a
    where e.competition_id = ${ultimate} and e.slug = 'f-200m' and a.slug = 'julien-alfred';
    insert into results (event_id, athlete_id, rank, mark)
    select e.id, a.id, 1, '21.99' from events e, athletes a
    where e.competition_id = ${ultimate} and e.slug = 'f-200m' and a.slug = 'julien-alfred';
    ${state}
    -- when it is put back, twice
    ${restore}
    ${state}
    ${restore}
    ${state}
    rollback;`);
  const [opened, first, second] = output
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line) as State);
  return [opened!, first!, second!];
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  describe("Ultimate Championship put back after a pre-production e2e run", () => {
    it("brings back the real dates, finished events and official results, without what the tests left", () => {
      const [opened, restored] = afterRun();

      expect(restored.competition).toEqual({
        startsOn: "2026-09-11",
        endsOn: "2026-09-13",
        status: "finished",
      });
      expect(restored.events.length).toBeGreaterThan(0);
      for (const event of restored.events) {
        expect(event.status).toBe("finished");
        expect(Date.parse(event.startsAt)).toBeGreaterThanOrEqual(Date.parse("2026-09-11T00:00Z"));
        expect(Date.parse(event.startsAt)).toBeLessThan(Date.parse("2026-09-14T00:00Z"));
        expect(Date.parse(event.startsAt) - Date.parse(event.lockAt)).toBe(5 * 60_000);
      }
      // 20:35 in Budapest (seed.sql).
      expect(restored.events.find((e) => e.slug === "f-100m")?.startsAt).toBe("2026-09-12T18:35Z");
      expect(restored.results.filter((r) => r.event === "f-100m")).toEqual([
        { event: "f-100m", athlete: "melissa-jefferson-wooden", rank: 1, mark: "10.62" },
        { event: "f-100m", athlete: "julien-alfred", rank: 2, mark: "10.74" },
        { event: "f-100m", athlete: "sha-carri-richardson", rank: 3, mark: "10.76" },
      ]);
      // The test's result on the 200 m is gone, the official podium is back.
      expect(restored.results.filter((r) => r.event === "f-200m")).toEqual([
        { event: "f-200m", athlete: "melissa-jefferson-wooden", rank: 1, mark: "21.47" },
        { event: "f-200m", athlete: "gabby-thomas", rank: 2, mark: "21.77" },
        { event: "f-200m", athlete: "kayla-white", rank: 3, mark: "21.93" },
      ]);
      expect(restored.sheets).toBe(0);
      expect(restored.points).toBe(0);
      // The players' predictions stay as they were.
      expect(opened.predictions.length).toBeGreaterThan(0);
      expect(restored.predictions).toEqual(opened.predictions);
    });

    it("gives the same state when it is run a second time", () => {
      const [, first, second] = afterRun();

      expect(second).toEqual(first);
    });
  });
} else {
  describe("Ultimate Championship put back after a pre-production e2e run", () => {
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
