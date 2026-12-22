import { describe, expect, it } from "vitest";

import { DEFAULT_RULES } from "@/domain/scoring";

import {
  createFictionalPlayers,
  createTestCompetition,
  createTestEvent,
  sql,
} from "./contract/database";
import { pointsRepositoryContract } from "./contract/points-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryPointsStore, createSupabasePointsRepository } from "./index";

pointsRepositoryContract("in-memory fake", async () => {
  const [eventId, adminId, playerId] = [crypto.randomUUID(), "admin", "player"];
  const athleteIds = ["a1", "a2", "a3", "a4"];
  const store = createInMemoryPointsStore({
    [eventId]: {
      lockAt: new Date(Date.now() - 60_000).toISOString(),
      results: athleteIds.slice(0, 3).map((athleteId, i) => ({ athleteId, rank: i + 1 })),
      predictions: [
        { userId: adminId, first: "a1", second: "a2", third: "a3" },
        { userId: playerId, first: "a1", second: "a4", third: "a2" },
      ],
      rules: DEFAULT_RULES,
    },
  });
  return {
    competitionSlug: "ultimate-championship-2026",
    eventId,
    athleteIds,
    adminId,
    playerId,
    admin: store.session({ isAdmin: true }),
    player: store.session({ isAdmin: false }),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  pointsRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    // An event of its own: open while the predictions are written, then locked, then its result.
    const { competitionSlug, eventId, athleteIds: ids } = createTestEvent();
    const [a1, a2, a3, a4] = ids as [string, string, string, string];
    sql(`insert into predictions (user_id, event_id, p1, p2, p3) values
      ('${admin.userId}', '${eventId}', '${a1}', '${a2}', '${a3}'),
      ('${player.userId}', '${eventId}', '${a1}', '${a4}', '${a2}')`);
    sql(
      `update events set lock_at = now() - interval '1 minute', starts_at = now() where id = '${eventId}'`,
    );
    sql(`insert into results (event_id, athlete_id, rank) values
      ('${eventId}', '${a1}', 1), ('${eventId}', '${a2}', 2), ('${eventId}', '${a3}', 3)`);
    return {
      competitionSlug,
      eventId,
      athleteIds: ids,
      adminId: admin.userId,
      playerId: player.userId,
      admin: createSupabasePointsRepository(admin.client),
      player: createSupabasePointsRepository(player.client),
    };
  });

  describe("Supabase points repository past PostgREST's 1 000 rows (#2147)", () => {
    it("counts every scored final and reads every score line of a final past 1 000 lines", async () => {
      // given a competition of two finals: 1 100 score lines on the first, then one on the second
      const admin = await signedInPlayer(url, key);
      await promoteToAdmin(admin);
      const players = createFictionalPlayers(1100);
      const { competitionSlug, events } = createTestCompetition({ open: 0, locked: 2 });
      const [first, second] = events.map((e) => e.eventId) as [string, string];
      sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
        select p.id, e.competition_id, e.id, 'prediction', 3, 'prediction'
        from (${players}) p, events e where e.id = '${first}'`);
      sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
        select p.id, e.competition_id, e.id, 'prediction', 3, 'prediction'
        from (${players} limit 1) p, events e where e.id = '${second}'`);
      const repository = createSupabasePointsRepository(admin.client);

      // when the back-office reads where the competition stands, and the lines of the first final
      const progress = await repository.progress(competitionSlug);
      const lines = await repository.findEventScores(first);

      // then both finals count as scored, and no line of the first is cut
      expect([...progress.scored].sort()).toEqual([first, second].sort());
      expect(lines).toHaveLength(1100);
    });
  });
} else {
  describe("Supabase points repository", () => {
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
