import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";

import { DEFAULT_JOKER_VALUES } from "@/domain/joker-values";
import { DEFAULT_RULES } from "@/domain/scoring";

import {
  createFictionalPlayers,
  deleteFictionalPlayers,
  createTestCompetition,
  createTestEvent,
  sql,
  sqlBulk,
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

  describe("Supabase points repository and the scale of a competition (#1309)", () => {
    it("scores a final with the scale of its competition, not the current one", async () => {
      // given a competition past its first lock, whose scale was put right
      const admin = await signedInPlayer(url, key);
      await promoteToAdmin(admin);
      const { events } = createTestCompetition({ open: 0, locked: 1 });
      sql(`insert into scale_versions (key, value, corrects)
        select r.key, r.value, e.competition_id from events e,
          lateral (values ('exact_slot', 9), ('joker_double', 2.5),
                          ('tolerance:' || e.discipline, 0.33)) r(key, value)
        where e.id = '${events[0]!.eventId}'`);

      // when its final is read to be scored
      const event = await createSupabasePointsRepository(admin.client).loadEvent(
        events[0]!.eventId,
      );

      // then it counts with that scale
      expect(event!.rules).toEqual({ ...DEFAULT_RULES, exactSlot: 9 });
      expect(event!.jokerValues).toEqual({ ...DEFAULT_JOKER_VALUES, double: 2.5 });
      expect(event!.bets!.tolerance).toBe(0.33);
    });
  });

  describe("Supabase points repository past PostgREST's 1 000 rows (#2147)", () => {
    // the 1 100 players are created once for the file: every test keeps its own competition
    let manyPlayers: string | undefined;
    const players1100 = () => (manyPlayers ??= createFictionalPlayers(1100));
    afterAll(() => {
      if (manyPlayers) deleteFictionalPlayers(manyPlayers);
    });

    it("counts every scored final and reads every score line of a final past 1 000 lines", async () => {
      // given a competition of two finals: 1 100 score lines on the first, then one on the second
      const admin = await signedInPlayer(url, key);
      await promoteToAdmin(admin);
      const players = players1100();
      const { competitionSlug, events } = createTestCompetition({ open: 0, locked: 2 });
      const [first, second] = events.map((e) => e.eventId) as [string, string];
      sqlBulk(
        `insert into score_events (user_id, competition_id, event_id, source, points, reason)
        select p.id, e.competition_id, e.id, 'prediction', 3, 'prediction'
        from (${players}) p, events e where e.id = '${first}'`,
        ["score_events"],
      );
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

    it("loads every prediction of a final past 1 000 (#2376)", async () => {
      // given 1 100 predictions, made while the final was open
      const admin = await signedInPlayer(url, key);
      await promoteToAdmin(admin);
      const { eventId, athleteIds } = createTestEvent();
      const [a1, a2, a3] = athleteIds;
      sqlBulk(
        `insert into predictions (user_id, event_id, p1, p2, p3)
        select p.id, '${eventId}', '${a1}', '${a2}', '${a3}' from (${players1100()}) p`,
        ["predictions"],
      );
      sql(
        `update events set lock_at = now() - interval '1 minute', starts_at = now() where id = '${eventId}'`,
      );

      // when it is read to be scored
      const event = await createSupabasePointsRepository(admin.client).loadEvent(eventId);

      // then no player is cut off, none is read twice
      expect(event!.predictions).toHaveLength(1100);
      expect(new Set(event!.predictions.map((p) => p.userId)).size).toBe(1100);
    });

    it("reads every player's line once when the final is scored again between two pages (#2162)", async () => {
      // given a final with 1 100 score lines, and a reader whose final is scored again (delete,
      // then insert: new random ids) right after the first page comes back
      const admin = await signedInPlayer(url, key);
      await promoteToAdmin(admin);
      const players = players1100();
      const { competitionSlug, events } = createTestCompetition({ open: 0, locked: 1 });
      const eventId = events[0]!.eventId;
      sqlBulk(
        `insert into score_events (user_id, competition_id, event_id, source, points, reason)
        select p.id, e.competition_id, e.id, 'prediction', 3, 'prediction'
        from (${players}) p, events e where e.id = '${eventId}'`,
        ["score_events"],
      );
      const { data } = await admin.client.auth.getSession();
      let pages = 0;
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: {
          headers: { Authorization: `Bearer ${data.session!.access_token}` },
          fetch: async (input, init) => {
            const response = await fetch(input, init);
            if (String(input).includes("/score_events") && pages++ === 0) {
              sql(`with gone as (delete from score_events
                  where event_id = '${eventId}' and source = 'prediction' returning *)
                insert into score_events (user_id, competition_id, event_id, source, points, reason)
                select user_id, competition_id, event_id, source, points, reason from gone`);
            }
            return response;
          },
        },
      });
      const repository = createSupabasePointsRepository(client);

      // when the back-office reads the lines of the final, then where the competition stands
      const lines = await repository.findEventScores(eventId);
      pages = 0;
      const progress = await repository.progress(competitionSlug);

      // then every player has one line, and the final counts as scored
      expect(lines).toHaveLength(1100);
      expect(new Set(lines.map((l) => l.userId)).size).toBe(1100);
      expect(progress.scored).toEqual([eventId]);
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
