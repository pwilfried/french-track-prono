import { describe, it } from "vitest";

import { createTestCompetition, sql } from "./contract/database";
import { mySeasonReaderContract } from "./contract/my-season-reader.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryMySeasonReader, createSupabaseMySeasonReader } from "./index";

mySeasonReaderContract("in-memory fake", async () => {
  const e1 = { id: "e1", startsAt: "2026-11-23T19:00:00.000Z" };
  const e2 = { id: "e2", startsAt: "2026-11-30T19:00:00.000Z" };
  const event = (e: typeof e1, competitionSlug: string) => ({
    ...e,
    competitionSlug,
    discipline: "100 m",
    gender: "F" as const,
    round: "final" as const,
    family: "sprint" as const,
  });
  const store = createInMemoryMySeasonReader({
    events: [
      event(e1, "c1"),
      event(e2, "c2"),
      // A heat counts for no badge day, and a final of another season is left out.
      { ...event({ id: "h1", startsAt: e1.startsAt }, "c1"), round: "series" },
      event({ id: "x1", startsAt: e1.startsAt }, "other"),
      { ...event({ id: "k1", startsAt: e1.startsAt }, "c1"), cancelled: true },
    ],
    lines: [
      { userId: "ana", eventId: "e1", points: 12, reasons: [{ kind: "perfect_podium" }] },
      { userId: "bob", eventId: "e1", points: 3, reasons: [{ kind: "exact", slot: 1 }] },
      { userId: "bob", eventId: "e2", points: 5, reasons: [] },
      { userId: "cleo", eventId: "e1", points: 20, reasons: [] },
      { userId: "ana", eventId: "x1", points: 9, reasons: [] },
    ],
    predictions: [
      { userId: "ana", eventId: "e1", firstCountry: "GBR" },
      { userId: "ana", eventId: "e2", firstCountry: "FRA" },
      { userId: "bob", eventId: "e1", firstCountry: "FRA" },
    ],
    blocked: ["cleo"],
  });
  return {
    competitionSlugs: ["c1", "c2"],
    bob: { userId: "bob", reader: store.session("bob") },
    ana: { userId: "ana", reader: store.session("ana") },
    e1,
    e2,
    cancelledId: "k1",
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  mySeasonReaderContract("Supabase (local)", async () => {
    const [ana, bob] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    const one = createTestCompetition({ open: 2 });
    const two = createTestCompetition({ open: 1 });
    const [e1, e2] = [one.events[0]!, two.events[0]!];
    const cancelledId = one.events[1]!.eventId;
    sql(`update events set status = 'finished', cancelled_at = now(), cancel_reason = 'weather'
      where id = '${cancelledId}'`);
    const [a, b, c] = e1.athleteIds;
    // A French athlete of its own on the start list of e1: Bob picks them first.
    const tag = crypto.randomUUID().slice(0, 8);
    const french = sql(`
      with a as (
        insert into athletes (slug, name, country_code, gender)
        values ('test-fra-${tag}', 'Athlète ${tag}', 'FRA', 'F') returning id
      ), en as (
        insert into entries (event_id, athlete_id) select '${e1.eventId}', id from a returning athlete_id
      )
      select id from a`);
    const [x, y, z] = e2.athleteIds;
    sql(`insert into predictions (user_id, event_id, p1, p2, p3) values
      ('${ana.userId}', '${e1.eventId}', '${a}', '${b}', '${c}'),
      ('${ana.userId}', '${e2.eventId}', '${x}', '${y}', '${z}'),
      ('${bob.userId}', '${e1.eventId}', '${french}', '${a}', '${b}')`);
    const score = (userId: string, eventId: string, points: number, reasons: unknown[]) =>
      sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
        select '${userId}', competition_id, id, 'prediction', ${points}, 'prediction',
               '${JSON.stringify({ reasons })}'::jsonb
        from events where id = '${eventId}'`);
    score(ana.userId, e1.eventId, 12, [{ kind: "perfect_podium" }]);
    score(bob.userId, e1.eventId, 3, [{ kind: "exact", slot: 1 }]);
    score(bob.userId, e2.eventId, 5, []);
    const startsAt = (eventId: string) =>
      new Date(
        sql(
          `select to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') from events where id = '${eventId}'`,
        ),
      ).toISOString();
    return {
      competitionSlugs: [one.competitionSlug, two.competitionSlug],
      bob: { userId: bob.userId, reader: createSupabaseMySeasonReader(bob.client) },
      ana: { userId: ana.userId, reader: createSupabaseMySeasonReader(ana.client) },
      e1: { id: e1.eventId, startsAt: startsAt(e1.eventId) },
      e2: { id: e2.eventId, startsAt: startsAt(e2.eventId) },
      cancelledId,
    };
  });
} else {
  describe("Supabase season reader", () => {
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
