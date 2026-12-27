import { describe, expect, it } from "vitest";

import type { GameMomentRepository } from "@/application/game-moments";
import type { GameMoment } from "@/domain/game-moments";

import { TEST_OUTFIT } from "./test-player";

/**
 * A competition `competitionSlug` named `competitionName`; two players, `leaderId` (pseudo
 * `leaderPseudo`) and `otherId` (`otherPseudo`). `admin` acts as an admin, `leader` as the first
 * player, `reader` as a player in no league. `day` is an evening of the test alone, `season` a
 * season of the test alone.
 */
export type GameMomentWorld = {
  admin: GameMomentRepository;
  leader: GameMomentRepository;
  reader: GameMomentRepository;
  competitionSlug: string;
  competitionName: string;
  leaderId: string;
  leaderPseudo: string;
  otherId: string;
  otherPseudo: string;
  day: string;
  season: number;
};

/** Contract of the GameMomentRepository port, run against the in-memory fake AND Supabase. */
export function gameMomentContract(name: string, world: () => Promise<GameMomentWorld>) {
  describe(`GameMomentRepository contract: ${name}`, () => {
    const newLeader = (w: GameMomentWorld, points = 30): GameMoment => ({
      key: `new_leader:${w.day}`,
      kind: "new_leader",
      day: w.day,
      subjectId: w.leaderId,
      points,
      otherId: w.otherId,
      otherPoints: 12,
    });
    const mine = async (repo: GameMomentRepository, w: GameMomentWorld) =>
      (await repo.latest()).filter((m) => m.key === `new_leader:${w.day}`);

    it("refuses a player who is not an admin", async () => {
      const w = await world();
      expect(await w.leader.evenings(w.competitionSlug)).toBe("not_admin");
      expect(await w.leader.publish(w.competitionSlug, [w.day], [newLeader(w)])).toBe("not_admin");
    });

    it("keeps a fact once, updated when it changed, taken out when the evening no longer tells it", async () => {
      const w = await world();
      expect(await w.admin.publish(w.competitionSlug, [w.day], [newLeader(w)])).toBe(1);
      expect(await w.admin.publish(w.competitionSlug, [w.day], [newLeader(w)])).toBe(0);
      expect(await w.admin.publish(w.competitionSlug, [w.day], [newLeader(w, 31)])).toBe(1);
      expect(await mine(w.reader, w)).toHaveLength(1);
      await w.admin.publish(w.competitionSlug, [w.day], []);
      expect(await mine(w.reader, w)).toEqual([]);
    });

    it("shows any player the pseudos and points, the moment marked for its n° 1 alone", async () => {
      const w = await world();
      await w.admin.publish(w.competitionSlug, [w.day], [newLeader(w)]);
      const [seen] = await mine(w.reader, w);
      expect(seen).toMatchObject({
        kind: "new_leader",
        day: w.day,
        competitionName: w.competitionName,
        competitionSlug: w.competitionSlug,
        pseudo: w.leaderPseudo,
        outfit: TEST_OUTFIT,
        points: 30,
        otherPseudo: w.otherPseudo,
        otherPoints: 12,
        isMe: false,
      });
      expect(JSON.stringify(seen)).not.toContain(w.leaderId);
      expect((await mine(w.leader, w))[0]?.isMe).toBe(true);
    });

    const seasonPodium = (w: GameMomentWorld): GameMoment => ({
      key: `season_podium:${w.season}`,
      kind: "season_podium",
      day: `${w.season}-09-30`,
      season: w.season,
      podium: [
        { id: w.leaderId, points: 2184, rank: 1 },
        { id: w.otherId, points: 2170, rank: 2 },
      ],
    });
    const ofSeason = async (repo: GameMomentRepository, w: GameMomentWorld) =>
      (await repo.latest()).filter((m) => m.season === w.season);

    it("refuses the season to a player who is not an admin", async () => {
      const w = await world();
      expect(await w.leader.season(w.season)).toBe("not_admin");
      expect(await w.leader.publishSeason(w.season, [seasonPodium(w)])).toBe("not_admin");
    });

    it("keeps the podium of a season once, with pseudos and points, and takes it out when gone", async () => {
      const w = await world();
      expect(await w.admin.publishSeason(w.season, [seasonPodium(w)])).toBe(1);
      expect(await w.admin.publishSeason(w.season, [seasonPodium(w)])).toBe(0);
      const [seen] = await ofSeason(w.reader, w);
      expect(seen).toMatchObject({
        kind: "season_podium",
        day: `${w.season}-09-30`,
        season: w.season,
        isMe: false,
        podium: [
          { pseudo: w.leaderPseudo, outfit: TEST_OUTFIT, points: 2184, rank: 1, isMe: false },
          { pseudo: w.otherPseudo, outfit: TEST_OUTFIT, points: 2170, rank: 2, isMe: false },
        ],
      });
      expect(seen?.competitionSlug).toBeUndefined();
      expect(JSON.stringify(seen)).not.toContain(w.leaderId);
      const [theirs] = await ofSeason(w.leader, w);
      expect(theirs?.isMe).toBe(true);
      expect(theirs?.podium?.[0]?.isMe).toBe(true);
      await w.admin.publishSeason(w.season, []);
      expect(await ofSeason(w.reader, w)).toEqual([]);
    });
  });
}
