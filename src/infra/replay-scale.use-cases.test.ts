import { describe, expect, it } from "vitest";

import type { CompetitionSummary } from "@/application/create-competition";
import { replayScale } from "@/application/replay-scale";
import { DEFAULT_RULES } from "@/domain/scoring";

import { createTestEvent, sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryPlayerStore,
  createInMemoryPointsStore,
  createInMemorySeasonStore,
  createInMemoryTrophyStore,
  createSupabaseCompetitionAdminRepository,
  createSupabasePlayerModerationRepository,
  createSupabasePointsRepository,
  createSupabaseSeasonRepository,
  createSupabaseTrophyRepository,
} from "./index";

type ReplayPorts = Parameters<typeof replayScale>[0];

/**
 * One finished competition with one final, its points computed: the admin predicted the perfect
 * podium, the player only its winner.
 */
type World = {
  slug: string;
  admin: ReplayPorts;
  player: ReplayPorts;
  /** Everything a real change of the scale or a computation would touch. */
  stored(): Promise<unknown>;
};

function replayScaleUseCase(name: string, world: () => Promise<World>) {
  describe(`replayScale with its adapters: ${name} (#2376)`, () => {
    const proposed = {
      rules: [
        { key: "exact_slot", value: 4 },
        { key: "perfect_podium", value: 5 },
      ],
      // Any competition of the test is over by then.
      today: "2099-01-01",
    };

    it("replays the last competition and writes nothing: no point, no scale, no log", async () => {
      const w = await world();
      const before = await w.stored();

      const replay = await replayScale(w.admin).execute(proposed);

      // 12 points become 17, 3 become 4
      expect(replay).toMatchObject({
        competition: { slug: w.slug },
        predictions: 2,
        changed: 2,
        averageChange: 3,
        topPlacesChanged: 0,
      });
      expect(await w.stored()).toEqual(before);
    });

    it("refuses a player who is not admin", async () => {
      const w = await world();

      await expect(replayScale(w.player).execute(proposed)).rejects.toMatchObject({
        code: "NOT_ADMIN",
      });
    });
  });
}

replayScaleUseCase("in-memory fakes", async () => {
  const slug = "indoor";
  const points = createInMemoryPointsStore(
    {
      final: {
        lockAt: "2027-02-20T17:00:00.000Z",
        results: ["a1", "a2", "a3"].map((athleteId, i) => ({ athleteId, rank: i + 1 })),
        predictions: [
          { userId: "admin", first: "a1", second: "a2", third: "a3" },
          { userId: "player", first: "a1", second: "a4", third: "a5" },
        ],
        rules: DEFAULT_RULES,
      },
    },
    slug,
  );
  await points.session({ isAdmin: true }).replaceEventScores("final", [
    { userId: "admin", points: 12, reasons: [] },
    { userId: "player", points: 3, reasons: [] },
  ]);
  const players = createInMemoryPlayerStore();
  const seasons = createInMemorySeasonStore();
  const trophies = createInMemoryTrophyStore({ players: {}, admins: ["admin"] });
  const summary = { slug, name: "Salle", endsOn: "2027-02-21", draft: false };
  const ports = (userId: string): ReplayPorts => ({
    competitions: { list: async () => [summary as CompetitionSummary] },
    points: points.session({ isAdmin: userId === "admin" }),
    players: players.session({ isAdmin: userId === "admin" }),
    trophies: trophies.session(userId),
    seasons: seasons.session(userId),
  });
  return {
    slug,
    admin: ports("admin"),
    player: ports("player"),
    stored: () => points.session({ isAdmin: true }).findEventScores("final"),
  };
});

// The real adapters run only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  replayScaleUseCase("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const { competitionSlug: slug, eventId, athleteIds, outsiderId } = createTestEvent();
    const [a1, a2, a3, a4] = athleteIds;
    sql(`insert into entries (event_id, athlete_id) values ('${eventId}', '${outsiderId}')`);
    sql(`insert into predictions (user_id, event_id, p1, p2, p3) values
      ('${admin.userId}', '${eventId}', '${a1}', '${a2}', '${a3}'),
      ('${player.userId}', '${eventId}', '${a1}', '${a4}', '${outsiderId}')`);
    sql(
      `update events set lock_at = now() - interval '1 minute', starts_at = now() where id = '${eventId}'`,
    );
    sql(`insert into results (event_id, athlete_id, rank) values
      ('${eventId}', '${a1}', 1), ('${eventId}', '${a2}', 2), ('${eventId}', '${a3}', 3)`);
    await createSupabasePointsRepository(admin.client).replaceEventScores(eventId, [
      { userId: admin.userId, points: 12, reasons: [] },
      { userId: player.userId, points: 3, reasons: [] },
    ]);
    const ports = ({ client }: typeof admin): ReplayPorts => ({
      // Only the test's own competition: the other tests' are in the same database.
      competitions: {
        list: async () =>
          (await createSupabaseCompetitionAdminRepository(client).list()).filter(
            (c) => c.slug === slug,
          ),
      },
      points: createSupabasePointsRepository(client),
      players: createSupabasePlayerModerationRepository(client),
      trophies: createSupabaseTrophyRepository(client),
      seasons: createSupabaseSeasonRepository(client),
    });
    return {
      slug,
      admin: ports(admin),
      player: ports(player),
      // A change of the scale always leaves a line of its admin in the Historique; the scale itself
      // is not compared, as other tests change it at the same time.
      stored: async () => ({
        points: sql(`select string_agg(id || ':' || points, ',' order by id) from score_events
          where event_id = '${eventId}'`),
        log: sql(`select count(*) from admin_actions where admin_id = '${admin.userId}'`),
        scale: sql(`select string_agg(key || ':' || value, ',' order by key)
          from competition_scale('${slug}')`),
      }),
    };
  });
} else {
  describe("replayScale with Supabase", () => {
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
