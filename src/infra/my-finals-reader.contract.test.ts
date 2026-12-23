import { describe, it } from "vitest";

import { createTestCompetition, sql } from "./contract/database";
import { myFinalsReaderContract } from "./contract/my-finals-reader.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryMyFinalsReader, createSupabaseMyFinalsReader } from "./index";

myFinalsReaderContract("in-memory fake", async () => {
  const f1 = { id: "f1", startsAt: "2026-05-31T19:00:00.000Z" };
  const f2 = { id: "f2", startsAt: "2026-07-10T19:00:00.000Z" };
  const common = {
    discipline: "100 m",
    family: "sprint" as const,
    competitionEndsOn: "2026-07-10",
    place: "Monaco",
  };
  const store = createInMemoryMyFinalsReader({
    finals: [
      { ...common, eventId: f1.id, startsAt: f1.startsAt },
      { ...common, eventId: f2.id, startsAt: f2.startsAt },
      { ...common, eventId: "h1", startsAt: f1.startsAt, round: "series" },
    ],
    lines: [
      { userId: "ana", eventId: "f1", points: 8 },
      { userId: "ana", eventId: "f2", points: 10 },
      { userId: "ana", eventId: "f2", points: 2 },
      { userId: "ana", eventId: "h1", points: 20 },
      { userId: "bob", eventId: "f1", points: 3 },
    ],
  });
  return {
    ana: store.session("ana"),
    bob: store.session("bob"),
    f1,
    f2,
    place: "Monaco",
    endsOn: "2026-07-10",
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  myFinalsReaderContract("Supabase (local)", async () => {
    const [ana, bob] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    const { competitionSlug, events } = createTestCompetition({ open: 3 });
    const [e1, e2, e3] = events.map((e) => e.eventId);
    // Two finals a day apart, then a heat: the heat counts for no PB.
    sql(`update events set starts_at = starts_at + interval '1 day' where id = '${e2}'`);
    sql(`update events set round = 'series' where id = '${e3}'`);
    const place = `Ville ${competitionSlug}`;
    sql(`update competitions set city = '${place}' where slug = '${competitionSlug}'`);
    const score = (userId: string, eventId: string, points: number, source = "prediction") =>
      sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
        select '${userId}', competition_id, id, '${source}', ${points}, 'test'
        from events where id = '${eventId}'`);
    score(ana.userId, e1!, 8);
    score(ana.userId, e2!, 10);
    score(ana.userId, e2!, 2, "streak");
    score(ana.userId, e3!, 20);
    score(bob.userId, e1!, 3);
    const startsAt = (eventId: string) =>
      new Date(
        sql(
          `select to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') from events where id = '${eventId}'`,
        ),
      ).toISOString();
    return {
      ana: createSupabaseMyFinalsReader(ana.client),
      bob: createSupabaseMyFinalsReader(bob.client),
      f1: { id: e1!, startsAt: startsAt(e1!) },
      f2: { id: e2!, startsAt: startsAt(e2!) },
      place,
      endsOn: sql(`select ends_on::text from competitions where slug = '${competitionSlug}'`),
    };
  });
} else {
  describe("Supabase finals reader", () => {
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
