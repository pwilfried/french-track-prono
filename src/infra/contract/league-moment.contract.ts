import { describe, expect, it } from "vitest";

import type { LeagueJokerPlay } from "@/application/league-jokers";
import type { LeagueMomentRepository } from "@/application/league-moments";

import { expectRankingPlays } from "./league-plays";
import { TEST_OUTFIT } from "./test-player";

/**
 * A league counting the competition `competitionSlug`, with its members `memberId` and `otherId`;
 * an event of it (`eventId`, a women's 100 m). `admin` acts as an admin, `member` and `other` as
 * the members, `outsider` as a player outside the league. On the event, `memberId` sabotaged
 * `otherId` and `otherId` played a chrono; `rankingPlays` are those jokers as the league's ranking
 * reads them (#1271).
 */
export type LeagueMomentWorld = {
  admin: LeagueMomentRepository;
  member: LeagueMomentRepository;
  other: LeagueMomentRepository;
  outsider: LeagueMomentRepository;
  leagueId: string;
  competitionSlug: string;
  competitionName: string;
  memberId: string;
  memberPseudo: string;
  otherId: string;
  otherPseudo: string;
  eventId: string;
  rankingPlays: LeagueJokerPlay[];
};

/** Contract of the LeagueMomentRepository port, run against the in-memory fake AND Supabase. */
export function leagueMomentContract(name: string, world: () => Promise<LeagueMomentWorld>) {
  describe(`LeagueMomentRepository contract: ${name}`, () => {
    const perfect = (w: LeagueMomentWorld) => ({
      key: `perfect_podium:${w.eventId}:${w.memberId}`,
      kind: "perfect_podium" as const,
      userId: w.memberId,
      eventId: w.eventId,
    });

    it("lists the leagues counting a competition to an admin, with their members", async () => {
      const w = await world();
      const leagues = await w.admin.leaguesOf(w.competitionSlug);
      expect(leagues).not.toBe("not_admin");
      const league = (leagues as Exclude<typeof leagues, "not_admin">).find(
        (l) => l.id === w.leagueId,
      );
      expect(league?.competitionSlugs).toContain(w.competitionSlug);
      expect(league?.members.map((m) => m.userId)).toContain(w.memberId);
    });

    it("gives the jokers of a league as its ranking reads them: target, mark and all (#1271)", async () => {
      const w = await world();
      const leagues = await w.admin.leaguesOf(w.competitionSlug);
      const league = (leagues as Exclude<typeof leagues, "not_admin">).find(
        (l) => l.id === w.leagueId,
      );

      expectRankingPlays(league?.jokerPlays, w);
    });

    it("publishes a fact once, and the member reads it in the feed", async () => {
      const w = await world();
      expect(await w.admin.publish(w.leagueId, [perfect(w)])).toBe(1);
      expect(await w.admin.publish(w.leagueId, [perfect(w)])).toBe(0);

      const feed = await w.member.feed(w.leagueId);
      expect(feed).toHaveLength(1);
      expect(feed[0]).toMatchObject({
        key: perfect(w).key,
        kind: "perfect_podium",
        pseudo: w.memberPseudo,
        outfit: TEST_OUTFIT,
        competitionName: w.competitionName,
        event: { discipline: "100 m", gender: "F" },
      });
    });

    it("tells a sabotage to every member, and one that missed to its author only (#1262)", async () => {
      const w = await world();
      const sabotage = {
        key: `sabotage:${w.eventId}:${w.memberId}`,
        kind: "sabotage" as const,
        userId: w.memberId,
        otherUserId: w.otherId,
        eventId: w.eventId,
        before: 42,
        points: 21,
      };
      const missed = {
        key: `sabotage_missed:${w.eventId}:${w.memberId}`,
        kind: "sabotage_missed" as const,
        userId: w.memberId,
        otherUserId: w.otherId,
        eventId: w.eventId,
      };
      expect(await w.admin.publish(w.leagueId, [sabotage, missed])).toBe(2);

      const seen = await w.other.feed(w.leagueId);
      expect(seen.map((m) => m.kind)).toEqual(["sabotage"]);
      expect(seen[0]).toMatchObject({
        pseudo: w.memberPseudo,
        otherPseudo: w.otherPseudo,
        before: 42,
        points: 21,
      });
      expect((await w.member.feed(w.leagueId)).map((m) => m.kind).sort()).toEqual([
        "sabotage",
        "sabotage_missed",
      ]);
    });

    it("tells a mirror with the leader copied and the points (#1262)", async () => {
      const w = await world();
      const mirror = {
        key: `mirror:${w.eventId}:${w.memberId}`,
        kind: "mirror" as const,
        userId: w.memberId,
        otherUserId: w.otherId,
        eventId: w.eventId,
        leaderPoints: 21,
        points: 26,
      };
      expect(await w.admin.publish(w.leagueId, [mirror])).toBe(1);
      expect((await w.other.feed(w.leagueId))[0]).toMatchObject({
        kind: "mirror",
        otherPseudo: w.otherPseudo,
        leaderPoints: 21,
        points: 26,
      });
    });

    it("leaves out a player who is not a member", async () => {
      const w = await world();
      const stranger = {
        ...perfect(w),
        key: "perfect_podium:x:stranger",
        userId: crypto.randomUUID(),
      };
      expect(await w.admin.publish(w.leagueId, [stranger])).toBe(0);
    });

    it("refuses a player who is not an admin, and shows nothing outside the league", async () => {
      const w = await world();
      expect(await w.member.leaguesOf(w.competitionSlug)).toBe("not_admin");
      expect(await w.member.publish(w.leagueId, [perfect(w)])).toBe("not_admin");
      await w.admin.publish(w.leagueId, [perfect(w)]);
      expect(await w.outsider.feed(w.leagueId)).toEqual([]);
    });
  });
}
