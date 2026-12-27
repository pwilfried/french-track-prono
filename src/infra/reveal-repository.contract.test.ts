import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";

import type { RevealedPrediction } from "@/application/reveal";

import {
  createFictionalPlayers,
  createTestCompetition,
  deleteFictionalPlayers,
  sql,
  sqlBulk,
} from "./contract/database";
import { revealRepositoryContract } from "./contract/reveal-repository.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryRevealRepository, createSupabaseRevealRepository } from "./index";

revealRepositoryContract("in-memory fake", async () => {
  const athleteIds = ["a", "b", "c", "d"];
  const of = (userId: string, first: string, second: string): RevealedPrediction => ({
    predictionId: `${userId}-p`,
    userId,
    pseudo: userId.toUpperCase(),
    bib: { number: 7, color: "blue" },
    podium: { first, second, third: "c" },
    reactions: [],
    score: null,
  });
  const anna = {
    ...of("anna", "a", "b"),
    reactions: [{ userId: "bob", reaction: "record" as const }],
    score: {
      points: 7,
      reasons: [{ kind: "exact" as const, slot: 1 as const }, { kind: "flair" as const }],
    },
  };
  return {
    annaId: "anna",
    bobId: "bob",
    athleteIds,
    openEventId: "open",
    lockedEventId: "locked",
    bob: createInMemoryRevealRepository({
      open: {
        locked: false,
        predictions: [of("anna", "a", "b"), of("bob", "b", "a")],
      },
      locked: { locked: true, predictions: [anna, of("bob", "b", "a")] },
    }),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  revealRepositoryContract("Supabase (local)", async () => {
    const [anna, bob] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    const { events } = createTestCompetition({ open: 2 });
    const open = events[0]!;
    const locked = events[1]!;
    const athleteIds = locked.athleteIds;
    for (const e of [open, locked]) {
      const [a, b, c] = e.athleteIds as [string, string, string];
      sql(`insert into predictions (user_id, event_id, p1, p2, p3) values
        ('${anna.userId}', '${e.eventId}', '${a}', '${b}', '${c}'),
        ('${bob.userId}', '${e.eventId}', '${b}', '${a}', '${c}')`);
    }
    sql(`update events set lock_at = now() - interval '1 minute' where id = '${locked.eventId}'`);
    sql(`insert into reactions (prediction_id, user_id, emoji)
      select id, '${bob.userId}', 'record' from predictions where event_id = '${locked.eventId}' and user_id = '${anna.userId}'`);
    // Anna's computed points, with the flair (as the admin's computation would write them).
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
      select '${anna.userId}', e.competition_id, e.id, 'prediction', 7, 'prediction',
             '{"reasons":[{"kind":"exact","slot":1},{"kind":"flair"}]}'::jsonb
      from events e where e.id = '${locked.eventId}'`);
    return {
      annaId: anna.userId,
      bobId: bob.userId,
      athleteIds,
      openEventId: open.eventId,
      lockedEventId: locked.eventId,
      bob: createSupabaseRevealRepository(bob.client),
    };
  });

  describe("Supabase reveal repository past PostgREST's 1 000 rows (#2147)", () => {
    // the 1 100 players are created once for the file: every test keeps its own competition
    let manyPlayers: string | undefined;
    const players1100 = () => (manyPlayers ??= createFictionalPlayers(1100));
    afterAll(() => {
      if (manyPlayers) deleteFictionalPlayers(manyPlayers);
    });

    it("shows every podium of a locked final with more than 1 000 of them, each with its points", async () => {
      // given 1 100 players with a podium and their points on one final, then locked
      const reader = await signedInPlayer(url, key);
      const players = players1100();
      const { events } = createTestCompetition({ open: 1 });
      const { eventId, athleteIds } = events[0]!;
      const [a, b, c] = athleteIds as [string, string, string];
      sqlBulk(
        `insert into predictions (user_id, event_id, p1, p2, p3)
        select id, '${eventId}', '${a}', '${b}', '${c}' from (${players}) p`,
        ["predictions"],
      );
      sql(`update events set lock_at = now() - interval '1 minute' where id = '${eventId}'`);
      sqlBulk(
        `insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
        select p.id, e.competition_id, e.id, 'prediction', 12, 'prediction',
               '{"reasons":[{"kind":"perfect_podium"}]}'::jsonb
        from (${players}) p, events e where e.id = '${eventId}'`,
        ["score_events"],
      );

      // when another player opens the reveal
      const reveal = await createSupabaseRevealRepository(reader.client).listForEvent(eventId);

      // then none is cut, and none misses its points
      expect(reveal.predictions).toHaveLength(1100);
      expect(new Set(reveal.predictions.map((p) => p.predictionId)).size).toBe(1100);
      expect(reveal.predictions.filter((p) => p.score?.points !== 12)).toEqual([]);
    });

    it("gives every podium its points when the final is scored again between two pages (#2162)", async () => {
      // given 1 100 podiums with their points on a locked final, and a reader whose final is
      // scored again (delete, then insert: new random ids) after the first page of score lines
      const reader = await signedInPlayer(url, key);
      const players = players1100();
      const { events } = createTestCompetition({ open: 1 });
      const { eventId, athleteIds } = events[0]!;
      const [a, b, c] = athleteIds as [string, string, string];
      sqlBulk(
        `insert into predictions (user_id, event_id, p1, p2, p3)
        select id, '${eventId}', '${a}', '${b}', '${c}' from (${players}) p`,
        ["predictions"],
      );
      sql(`update events set lock_at = now() - interval '1 minute' where id = '${eventId}'`);
      sqlBulk(
        `insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
        select p.id, e.competition_id, e.id, 'prediction', 12, 'prediction',
               '{"reasons":[{"kind":"perfect_podium"}]}'::jsonb
        from (${players}) p, events e where e.id = '${eventId}'`,
        ["score_events"],
      );
      const { data } = await reader.client.auth.getSession();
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
                insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
                select user_id, competition_id, event_id, source, points, reason, detail from gone`);
            }
            return response;
          },
        },
      });

      // when the reveal is opened
      const reveal = await createSupabaseRevealRepository(client).listForEvent(eventId);

      // then every podium has its points
      expect(reveal.predictions).toHaveLength(1100);
      expect(reveal.predictions.filter((p) => p.score?.points !== 12)).toEqual([]);
    });
  });
} else {
  describe("Supabase reveal repository", () => {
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
