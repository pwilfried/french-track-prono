import { describe, it } from "vitest";

import type { RankingLine } from "@/application/rankings";
import { competitionDay } from "@/domain/competition";

import { createTestEvent, sql } from "./contract/database";
import { eveningRankingRepositoryContract } from "./contract/evening-ranking-repository.contract";
import { signedInPlayer } from "./contract/test-player";
import {
  createInMemoryEveningRankingRepository,
  createSupabaseEveningRankingRepository,
} from "./index";

const startsAt = "2026-11-24T19:00:00.000Z";
const lineOf = (userId: string, points: number, reasons: RankingLine["reasons"]): RankingLine => ({
  userId,
  pseudo: userId.toUpperCase(),
  bib: { number: 7, color: "blue" },
  points,
  reasons,
  eventId: "e1",
  eventStartsAt: startsAt,
});

eveningRankingRepositoryContract("in-memory fake", async () => ({
  competitionSlug: "c",
  day: competitionDay(startsAt),
  ana: { userId: "ana", pseudo: "ANA" },
  bob: { userId: "bob", pseudo: "BOB" },
  reader: createInMemoryEveningRankingRepository({
    c: [
      lineOf("ana", 12, [{ kind: "perfect_podium" }]),
      lineOf("bob", 3, [{ kind: "exact", slot: 1 }]),
    ],
  }),
}));

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  eveningRankingRepositoryContract("Supabase (local)", async () => {
    const [ana, bob] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    const { competitionSlug, eventId } = createTestEvent();
    const eventStartsAt = new Date(
      sql(`select to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        from events where id = '${eventId}'`),
    ).toISOString();
    const lines = [
      { userId: ana.userId, points: 12, reasons: [{ kind: "perfect_podium" }] },
      { userId: bob.userId, points: 3, reasons: [{ kind: "exact", slot: 1 }] },
    ];
    for (const l of lines) {
      // A new profile draws a random bib: pin it to the expected one.
      sql(`update profiles set bib_number = 7, bib_color = 'blue' where id = '${l.userId}'`);
      sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
        select '${l.userId}', competition_id, id, 'prediction', ${l.points}, 'prediction',
               '${JSON.stringify({ reasons: l.reasons })}'::jsonb
        from events where id = '${eventId}'`);
    }
    const pseudoOf = (id: string) => sql(`select pseudo from profiles where id = '${id}'`);
    return {
      competitionSlug,
      day: competitionDay(eventStartsAt),
      ana: { userId: ana.userId, pseudo: pseudoOf(ana.userId) },
      bob: { userId: bob.userId, pseudo: pseudoOf(bob.userId) },
      reader: createSupabaseEveningRankingRepository(bob.client),
    };
  });
} else {
  describe("Supabase evening ranking repository", () => {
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
