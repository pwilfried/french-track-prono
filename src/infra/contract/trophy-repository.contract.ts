import { describe, expect, it } from "vitest";

import type { LeagueJokerPlay } from "@/application/league-jokers";
import type { TrophyAnnouncements, TrophyRepository } from "@/application/trophies";
import type { Trophy } from "@/domain/trophies";

import { expectRankingPlays } from "./league-plays";

const NONE: TrophyAnnouncements = { moments: [], news: [] };

/**
 * A season with one predictions league (`leagueId`, `leagueName`) of `player` and `mate`, whose
 * only competition ends in `season`; `outsider` is in no league with them; `admin` is an admin.
 * On `eventId`, `player` sabotaged `mate` and `mate` played a chrono; `rankingPlays` are those
 * jokers as the league's ranking reads them (#1271).
 */
export type TrophyWorld = {
  season: number;
  playerId: string;
  playerPseudo: string;
  adminId: string;
  adminPseudo: string;
  mateId: string;
  leagueId: string;
  leagueName: string;
  admin: TrophyRepository;
  player: TrophyRepository;
  mate: TrophyRepository;
  outsider: TrophyRepository;
  eventId: string;
  rankingPlays: LeagueJokerPlay[];
  /** The pentathlon of the season's competition, final: `player` won it (#2341). */
  pentathlonId: string;
  pentathlonName: string;
};

/** Contract of the TrophyRepository port, run against the in-memory fake AND Supabase. */
export function trophyRepositoryContract(name: string, world: () => Promise<TrophyWorld>) {
  describe(`TrophyRepository contract: ${name}`, () => {
    const gold = (w: TrophyWorld): Trophy => ({
      userId: w.playerId,
      season: w.season,
      kind: "league",
      metal: "gold",
      leagueId: w.leagueId,
      leagueName: w.leagueName,
      animal: "guepard",
    });
    const chrono = (w: TrophyWorld): Trophy => ({
      ...gold(w),
      kind: "chrono",
      metal: null,
      animal: null,
    });

    it("gives the admin the leagues with a competition in the season", async () => {
      const w = await world();

      const facts = await w.admin.seasonFacts(w.season);

      const league = facts.leagues.find((l) => l.id === w.leagueId);
      expect(league).toMatchObject({ name: w.leagueName, families: [] });
      expect(league!.members.map((m) => m.userId).sort()).toEqual([w.playerId, w.mateId].sort());
      expect(league!.competitions).toHaveLength(1);
      expect(facts.competitions.map((c) => c.slug)).toContain(league!.competitions[0]!.slug);
    });

    it("gives the winner of a pentathlon whose ranking is final, and keeps the trophy (#2341)", async () => {
      const w = await world();
      const won: Trophy = {
        userId: w.playerId,
        season: w.season,
        kind: "pentathlon",
        metal: "gold",
        leagueId: w.pentathlonId,
        leagueName: w.pentathlonName,
        animal: "renard",
      };

      // Its own championship only: another test of the file may have drawn the same season.
      const { pentathlons } = await w.admin.seasonFacts(w.season);
      expect(pentathlons?.filter((p) => p.competitionId === w.pentathlonId)).toEqual([
        {
          competitionId: w.pentathlonId,
          competitionName: w.pentathlonName,
          winnerIds: [w.playerId],
        },
      ]);
      await w.admin.replaceSeason(w.season, [won], { moments: [], news: [won] });
      expect(await w.player.ofPlayer(w.playerId)).toEqual([won]);
    });

    it("gives the winner of « Ma sélection » with the last day of the championship (#2344)", async () => {
      const w = await world();
      const { nationalTeams } = await w.admin.seasonFacts(w.season);
      expect(nationalTeams?.filter((t) => t.competitionId === w.pentathlonId)).toEqual([
        {
          competitionId: w.pentathlonId,
          competitionName: w.pentathlonName,
          endsOn: `${w.season}-07-12`,
          winnerIds: [w.playerId],
        },
      ]);
      const won: Trophy = {
        userId: w.playerId,
        season: w.season,
        kind: "national_team",
        metal: "gold",
        leagueId: w.pentathlonId,
        leagueName: w.pentathlonName,
        animal: "lievre",
      };
      await w.admin.replaceSeason(w.season, [won], { moments: [], news: [won] });
      expect(await w.player.ofPlayer(w.playerId)).toEqual([won]);
    });

    it("gives the jokers of a league as its ranking reads them: target, mark and all (#1271)", async () => {
      const w = await world();

      const facts = await w.admin.seasonFacts(w.season);

      const league = facts.leagues.find((l) => l.id === w.leagueId);
      expectRankingPlays(league?.jokerPlays, {
        memberId: w.playerId,
        otherId: w.mateId,
        eventId: w.eventId,
        rankingPlays: w.rankingPlays,
      });
    });

    it("replaces the trophies of a season, never twice the same", async () => {
      const w = await world();
      await w.admin.replaceSeason(w.season, [chrono(w)], NONE);

      await w.admin.replaceSeason(w.season, [gold(w), gold(w)], NONE);

      expect(await w.player.ofPlayer(w.playerId)).toEqual([gold(w)]);
    });

    it("gives the admin every trophy of the season, a kept one in its new metal", async () => {
      const w = await world();
      await w.admin.replaceSeason(w.season, [gold(w), chrono(w)], NONE);

      await w.admin.replaceSeason(w.season, [{ ...gold(w), metal: "silver" }], NONE);

      expect(await w.admin.seasonTrophies(w.season)).toEqual([{ ...gold(w), metal: "silver" }]);
      await expect(w.player.seasonTrophies(w.season)).rejects.toMatchObject({ code: "NOT_ADMIN" });
    });

    it("publishes the announcements of a draw, and takes the same ones again without error", async () => {
      const w = await world();
      const won = { ...chrono(w), points: 84 };
      const announcements: TrophyAnnouncements = {
        moments: [
          {
            feed: "league",
            leagueId: w.leagueId,
            key: `trophy:${w.season}:chrono:${w.leagueId}:${w.playerId}`,
            userId: w.playerId,
            trophy: "chrono",
            season: w.season,
            points: 84,
          },
        ],
        news: [won],
      };

      await w.admin.replaceSeason(w.season, [won], announcements);
      await w.admin.replaceSeason(w.season, [won], announcements);

      // The points are told, not kept with the trophy.
      expect(await w.player.ofPlayer(w.playerId)).toEqual([chrono(w)]);
    });

    it("lets the players of a league read each other's trophies, no one else", async () => {
      const w = await world();
      await w.admin.replaceSeason(w.season, [gold(w)], NONE);

      expect(await w.mate.ofPlayer(w.playerId)).toEqual([gold(w)]);
      expect(await w.outsider.ofPlayer(w.playerId)).toEqual([]);
    });

    it("celebrates a trophy once: unseen until its winner marks them seen (#1135)", async () => {
      const w = await world();
      await w.admin.replaceSeason(w.season, [gold(w)], NONE);

      expect(await w.player.unseen(w.playerId)).toEqual([gold(w)]);
      // A league mate neither sees them as theirs nor marks them.
      expect(await w.mate.unseen(w.playerId)).toEqual([]);
      await w.mate.markSeen();
      expect(await w.player.unseen(w.playerId)).toEqual([gold(w)]);

      await w.player.markSeen();
      expect(await w.player.unseen(w.playerId)).toEqual([]);
      // Drawing the same trophy again does not bring it back; a new metal does.
      await w.admin.replaceSeason(w.season, [gold(w)], NONE);
      expect(await w.player.unseen(w.playerId)).toEqual([]);
      await w.admin.replaceSeason(w.season, [{ ...gold(w), metal: "silver" }], NONE);
      expect(await w.player.unseen(w.playerId)).toEqual([{ ...gold(w), metal: "silver" }]);
    });

    it("sets the FrenchTrack account by its pseudo among the team only, and clears it", async () => {
      const w = await world();

      expect(await w.admin.setWitness(w.adminPseudo.toUpperCase())).toBe("saved");
      expect(await w.admin.witness()).toBe(w.adminPseudo);
      expect((await w.admin.seasonFacts(w.season)).witnessId).toBe(w.adminId);
      expect(await w.admin.setWitness("Personne Inconnue")).toBe("unknown");
      // A player or a demo account is not of the team: refused, nothing changes.
      expect(await w.admin.setWitness(w.playerPseudo)).toBe("unknown");
      expect(await w.admin.witness()).toBe(w.adminPseudo);
      expect(await w.admin.setWitness("")).toBe("cleared");
      expect(await w.admin.witness()).toBeNull();
    });

    it("refuses a player who is not an admin", async () => {
      const w = await world();

      await expect(w.player.seasonFacts(w.season)).rejects.toMatchObject({ code: "NOT_ADMIN" });
      await expect(w.player.replaceSeason(w.season, [gold(w)], NONE)).rejects.toMatchObject({
        code: "NOT_ADMIN",
      });
      await expect(w.player.setWitness(w.playerPseudo)).rejects.toMatchObject({
        code: "NOT_ADMIN",
      });
      expect(await w.player.ofPlayer(w.playerId)).toEqual([]);
    });
  });
}
