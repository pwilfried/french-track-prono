import { describe, expect, it } from "vitest";

import type { RankingExclusionRepository } from "@/application/ranking-exclusions";

/**
 * A league (`leagueId`, `leagueName`) of `player` and `mate`, who posted the same podiums at the
 * same minute on 3 events of `season`: the database flags them. `outsiderId` is not in the league.
 */
export type RankingExclusionWorld = {
  season: number;
  leagueId: string;
  leagueName: string;
  playerId: string;
  mateId: string;
  outsiderId: string;
  /** Their pseudos, in their own order. */
  pseudos: string[];
  admin: RankingExclusionRepository;
  player: RankingExclusionRepository;
};

/** Contract of the RankingExclusionRepository port, run against the in-memory fake AND Supabase. */
export function rankingExclusionRepositoryContract(
  name: string,
  world: () => Promise<RankingExclusionWorld>,
) {
  describe(`RankingExclusionRepository contract: ${name}`, () => {
    it("lets no player read the flags, keep a podium or exclude", async () => {
      const w = await world();

      await expect(w.player.podiumFlags(w.season)).rejects.toMatchObject({ code: "NOT_ADMIN" });
      await expect(
        w.player.dismissFlag({
          leagueId: w.leagueId,
          season: w.season,
          userIds: [w.playerId, w.mateId],
        }),
      ).rejects.toMatchObject({ code: "NOT_ADMIN" });
      await expect(
        w.player.exclude({
          userIds: [w.mateId],
          leagueId: w.leagueId,
          season: w.season,
          reason: "other",
        }),
      ).rejects.toMatchObject({ code: "NOT_ADMIN" });
    });

    it("gives the admin the flagged group of the league, with its pseudos and signals", async () => {
      const w = await world();

      const flag = (await w.admin.podiumFlags(w.season)).find((f) => f.leagueId === w.leagueId);

      expect(flag).toMatchObject({
        leagueName: w.leagueName,
        season: w.season,
        sameEvents: 3,
        events: 3,
      });
      expect(flag!.players.map((p) => p.pseudo)).toEqual(w.pseudos);
      expect(flag!.players.map((p) => p.userId).sort()).toEqual([w.playerId, w.mateId].sort());
    });

    it("no longer flags a group kept as it is, and keeps it once", async () => {
      const w = await world();
      const group = { leagueId: w.leagueId, season: w.season, userIds: [w.mateId, w.playerId] };

      expect(typeof (await w.admin.dismissFlag(group))).toBe("string");

      const flags = await w.admin.podiumFlags(w.season);
      expect(flags.some((f) => f.leagueId === w.leagueId)).toBe(false);
      await expect(w.admin.dismissFlag(group)).rejects.toMatchObject({
        code: "PODIUM_FLAG_ALREADY_DISMISSED",
      });
    });

    it("excludes a member from the league's ranking once, and no one out of the league", async () => {
      const w = await world();
      const exclusion = {
        userIds: [w.mateId],
        leagueId: w.leagueId,
        season: w.season,
        reason: "copied_predictions" as const,
      };

      expect(typeof (await w.admin.exclude(exclusion))).toBe("string");

      await expect(w.admin.exclude(exclusion)).rejects.toMatchObject({
        code: "RANKING_ALREADY_EXCLUDED",
      });
      await expect(
        w.admin.exclude({ ...exclusion, userIds: [w.outsiderId] }),
      ).rejects.toMatchObject({ code: "RANKING_EXCLUSION_INVALID" });
    });

    it("no longer flags a group once one of its two accounts is excluded", async () => {
      const w = await world();

      await w.admin.exclude({
        userIds: [w.mateId],
        leagueId: w.leagueId,
        season: w.season,
        reason: "multi_account",
      });

      const flags = await w.admin.podiumFlags(w.season);
      expect(flags.some((f) => f.leagueId === w.leagueId)).toBe(false);
    });
  });
}
