import { describe, it } from "vitest";

import { createTestCompetition, joinTestLeague, sql } from "./contract/database";
import { eventCancellationContract } from "./contract/event-cancellation.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryEventCancellationRepository,
  createPublicSupabaseClient,
  createSupabaseEventCancellationRepository,
  createSupabaseEventReader,
} from "./index";

eventCancellationContract("in-memory fake", async () => {
  const event = (slug: string, extra: object = {}) => ({
    id: slug,
    slug,
    competitionSlug: "meeting",
    final: true,
    hasResult: false,
    effects: { players: 1, jokers: 1, teams: 0 },
    cancellation: null,
    ...extra,
  });
  const events = [
    event("predicted"),
    event("with-result", { hasResult: true }),
    event("heat", { final: false }),
  ];
  return {
    admin: createInMemoryEventCancellationRepository(events),
    player: createInMemoryEventCancellationRepository(events, false),
    competitionSlug: "meeting",
    predicted: events[0]!,
    withResult: events[1]!,
    heat: events[2]!,
    read: async (slug) => events.find((e) => e.slug === slug)!.cancellation,
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  eventCancellationContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const { competitionSlug, events } = createTestCompetition({ open: 3 });
    const [predicted, withResult, heat] = events.map((e) => ({
      id: e.eventId,
      slug: sql(`select slug from events where id = '${e.eventId}'`),
      athleteIds: e.athleteIds,
    })) as [Fixture, Fixture, Fixture];
    const [a, b, c] = predicted.athleteIds;
    sql(`insert into predictions (user_id, event_id, p1, p2, p3)
         values ('${player.userId}', '${predicted.id}', '${a}', '${b}', '${c}')`);
    joinTestLeague(player.userId, competitionSlug);
    const leagueId = sql(
      `select league_id from league_members where user_id = '${player.userId}' limit 1`,
    );
    sql(`insert into league_jokers (league_id, kind) values ('${leagueId}', 'double')
         on conflict do nothing`);
    sql(`insert into league_joker_plays (league_id, user_id, event_id, kind)
         values ('${leagueId}', '${player.userId}', '${predicted.id}', 'double')`);
    sql(`insert into results (event_id, athlete_id, rank)
         values ('${withResult.id}', '${withResult.athleteIds[0]}', 1)`);
    sql(`update events set round = 'series' where id = '${heat.id}'`);
    const reader = createSupabaseEventReader(createPublicSupabaseClient());
    return {
      admin: createSupabaseEventCancellationRepository(admin.client),
      player: createSupabaseEventCancellationRepository(player.client),
      competitionSlug,
      predicted,
      withResult,
      heat,
      read: async (slug) => (await reader.findBySlug(null, slug))?.cancellation ?? null,
    };
  });
} else {
  describe("Supabase event cancellations", () => {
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

type Fixture = { id: string; slug: string; athleteIds: string[] };
