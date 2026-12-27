import { describe, it } from "vitest";

import { seedAthletes, sql } from "./contract/database";
import { expressEveningRepositoryContract } from "./contract/express-evening-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryExpressEveningStore, createSupabaseExpressEveningRepository } from "./index";

const FAMILIES = [
  { discipline: "100 m", family: "sprint" },
  { discipline: "1500 m", family: "middle" },
  { discipline: "Saut en longueur", family: "horizontal_jumps" },
] as const;

expressEveningRepositoryContract("in-memory fake", async () => {
  const athleteIds = Array.from({ length: 6 }, (_, i) => `athlete-${i}`);
  const events = FAMILIES.map((f, i) => ({
    eventId: `event-${i}`,
    startsAt: new Date(Date.UTC(2030, 7, 13, 18, 15 * (i + 1))).toISOString(),
    athleteIds,
  }));
  const store = createInMemoryExpressEveningStore(
    [
      {
        slug: "meeting",
        name: "Meeting Express",
        startsOn: "2030-08-13",
        events: events.map((e, i) => ({
          eventId: e.eventId,
          discipline: FAMILIES[i]!.discipline,
          gender: "F",
          family: FAMILIES[i]!.family,
          unit: i === 2 ? "distance" : "time",
          lowerIsBetter: i !== 2,
          otherOdds: i === 0 ? 8 : null,
          startsAt: e.startsAt,
          entrants: athleteIds.map((athleteId, n) => ({
            athleteId,
            name: athleteId,
            seasonBest: null,
            odds: i === 0 && n === 0 ? 1.5 : null,
            outdoor: { sb: null, pb: i === 0 && n === 0 ? "10.90" : null },
            indoor: { sb: null, pb: i === 0 && n === 0 ? "11.00" : null },
          })),
        })),
      },
    ],
    { now: () => new Date("2030-08-13T10:00:00Z") },
  );
  return {
    admin: store.session({ isAdmin: true }),
    player: store.session({ isAdmin: false }),
    competitionSlug: "meeting",
    events,
    outsiderId: "outsider",
    restore: async () => {},
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  expressEveningRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const slug = `express-${crypto.randomUUID().slice(0, 8)}`;
    const ids = sql(
      `select string_agg(id::text, ',' order by id) from (${seedAthletes} limit 7) a`,
    ).split(",");
    // Its own athlete first, so that its records are no other test's.
    const own = sql(`insert into athletes (slug, name, country_code, gender)
      values ('${slug}', 'Athlète ${slug}', 'FRA', 'F') returning id`);
    const athleteIds = [own, ...ids.slice(0, 5)];
    const competitionId = sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Meeting Express', current_date + 10, current_date + 10) returning id`);
    const events = FAMILIES.map((f, i) => {
      const [eventId, startsAt] = sql(`
        with e as (
          insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
          values ('${competitionId}', '${slug}-${i}', '${f.discipline}', 'F',
                  date_trunc('minute', now()) + interval '10 days' + interval '15 minutes' * ${i + 1},
                  date_trunc('minute', now()) + interval '10 days')
          returning id, starts_at
        ), s as (
          insert into entries (event_id, athlete_id)
          select e.id, a.id::uuid from e, unnest(array['${athleteIds.join("','")}']) as a(id)
          returning event_id
        )
        select id || ' ' || to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS".000Z"') from e`).split(
        " ",
      );
      return { eventId: eventId!, startsAt: startsAt!, athleteIds };
    });
    // What prices the first athlete of the first event (#2513): odds and marks of the discipline.
    sql(`insert into event_odds (event_id, athlete_id, odds)
      values ('${events[0]!.eventId}', '${athleteIds[0]}', 1.5), ('${events[0]!.eventId}', null, 8)`);
    sql(`insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value, source)
      values ('${athleteIds[0]}', '100 m', 'pr', 'outdoor', '10.90', 10.9, 'wikidata'),
             ('${athleteIds[0]}', '100 m', 'pr', 'indoor', '11.00', 11, 'wikidata')`);
    return {
      admin: createSupabaseExpressEveningRepository(admin.client),
      player: createSupabaseExpressEveningRepository(player.client),
      competitionSlug: slug,
      events,
      outsiderId: ids[6]!,
      restore: async () => {
        sql(`delete from competitions where slug = '${slug}';
             delete from athletes where slug = '${slug}'`);
      },
    };
  });
} else {
  describe("Supabase Manager express evening repository", () => {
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
