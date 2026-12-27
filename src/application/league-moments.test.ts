import { describe, expect, it } from "vitest";

import type { FeedMoment, LeagueMoment } from "@/domain/league-moments";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { UseCaseError } from "./errors";
import {
  getLeagueFeed,
  publishLeagueMoments,
  type LeagueMomentRepository,
  type MomentLeague,
} from "./league-moments";
import type { RankingLine, RankingRepository } from "./rankings";

const line = (userId: string, eventId: string, points: number, perfect = false): RankingLine => ({
  userId,
  pseudo: userId.toUpperCase(),
  outfit: { ...DEFAULT_OUTFIT, number: 7, color: "blue" },
  points,
  reasons: perfect ? [{ kind: "perfect_podium" }] : [],
  eventId,
  eventStartsAt: `2026-11-15T19:00:00.000Z`,
  eventLockAt: `2026-11-15T19:00:00.000Z`,
});

/** A small store: the moments published by league, the feed read as `viewer`. */
function store(leagues: MomentLeague[], options: { admin?: boolean; viewer?: string } = {}) {
  const published = new Map<string, LeagueMoment[]>();
  const repository: LeagueMomentRepository = {
    leaguesOf: async (slug) =>
      options.admin === false
        ? "not_admin"
        : leagues.filter((l) => l.competitionSlugs.includes(slug)),
    publish: async (leagueId, moments) => {
      const known = published.get(leagueId) ?? [];
      const fresh = moments.filter((m) => !known.some((k) => k.key === m.key));
      published.set(leagueId, [...known, ...fresh]);
      return fresh.length;
    },
    feed: async (leagueId) => {
      const league = leagues.find((l) => l.id === leagueId);
      if (!league?.members.some((m) => m.userId === options.viewer)) return [];
      return (published.get(leagueId) ?? []).map((m): FeedMoment => ({
        key: m.key,
        kind: m.kind,
        happenedAt: "2026-11-15T19:00:00.000Z",
        pseudo: m.userId.toUpperCase(),
        competitionName: "Meeting",
      }));
    },
  };
  return { repository, published };
}

const ranking = (lines: Record<string, RankingLine[]>): RankingRepository => ({
  competitionLines: async (slug) => lines[slug] ?? [],
});

const friends: MomentLeague = {
  id: "friends",
  competitionSlugs: ["meeting"],
  members: [{ userId: "ana" }, { userId: "bob" }],
};

describe("league feed", () => {
  it("shows a perfect podium in the feed of the player's league once the points are computed", async () => {
    // Given Ana and Bob in a league, and Ana's perfect podium on the 100 m
    const { repository } = store([friends], { viewer: "bob" });
    const lines = { meeting: [line("ana", "100m", 25, true), line("bob", "100m", 4)] };

    // When the admin's computation publishes the moments, then Bob opens the feed
    await publishLeagueMoments({ moments: repository, ranking: ranking(lines) }).execute({
      competitionSlug: "meeting",
    });
    const groups = await getLeagueFeed({
      moments: repository,
      now: () => new Date("2026-11-15T21:00:00.000Z"),
    }).execute({ leagueId: "friends" });

    // Then the feed tells Ana's perfect podium tonight
    expect(groups).toHaveLength(1);
    expect(groups[0]!.title).toEqual({ kind: "tonight", competitionName: "Meeting" });
    expect(groups[0]!.moments.map((m) => [m.kind, m.pseudo])).toContainEqual([
      "perfect_podium",
      "ANA",
    ]);
  });

  it("publishes nothing new when the points are computed again", async () => {
    const { repository } = store([friends]);
    const ports = {
      moments: repository,
      ranking: ranking({ meeting: [line("ana", "100m", 25, true)] }),
    };

    expect(await publishLeagueMoments(ports).execute({ competitionSlug: "meeting" })).toBe(2);
    expect(await publishLeagueMoments(ports).execute({ competitionSlug: "meeting" })).toBe(0);
  });

  it("tells only what the league counts: a player who joined after the event is left out", async () => {
    const late: MomentLeague = {
      ...friends,
      members: [{ userId: "ana", joinedAt: "2026-11-16T00:00:00.000Z" }, { userId: "bob" }],
    };
    const { repository, published } = store([late]);
    await publishLeagueMoments({
      moments: repository,
      ranking: ranking({ meeting: [line("ana", "100m", 25, true)] }),
    }).execute({ competitionSlug: "meeting" });

    expect(published.get("friends") ?? []).toEqual([]);
  });

  it("counts the jokers played in the league: a double makes a member take the lead", async () => {
    // Given Ana leading after the 100 m, and Bob 3 points behind her after the long jump
    const later = (l: RankingLine, day: string, jokers?: RankingLine["jokers"]): RankingLine => ({
      ...l,
      eventStartsAt: `2026-11-${day}T19:00:00.000Z`,
      eventLockAt: `2026-11-${day}T19:00:00.000Z`,
      ...(jokers ? { jokers } : {}),
    });
    const lines = {
      meeting: [
        line("ana", "100m", 10),
        line("bob", "100m", 4),
        later(line("ana", "long", 2), "16"),
        later(line("bob", "long", 5), "16", { double: 10 } as RankingLine["jokers"]),
      ],
    };
    const publishedWith = async (league: MomentLeague) => {
      const { repository, published } = store([league]);
      await publishLeagueMoments({ moments: repository, ranking: ranking(lines) }).execute({
        competitionSlug: "meeting",
      });
      return (published.get("friends") ?? []).filter((m) => m.kind === "new_leader");
    };

    // When Bob played his double on the long jump, then when nobody played a joker
    const withJoker = await publishedWith({
      ...friends,
      jokerPlays: [{ userId: "bob", eventId: "long", joker: "double" }],
    });
    const without = await publishedWith(friends);

    // Then Bob takes the lead (14 against 12) only with the joker, as in the ranking
    expect(withJoker.map((m) => m.userId)).toEqual(["ana", "bob"]);
    expect(without.map((m) => m.userId)).toEqual(["ana"]);
  });

  it("tells the sabotage, the mirror and, to its author only, the sabotage that missed (#1262)", async () => {
    // Given Ana leading after the 100 m; on the long jump Ana 21, Bob 42, Cid 7, Dan 0: Ana then
    // Dan sabotage Bob, Cid plays the mirror
    const later = (l: RankingLine): RankingLine => ({
      ...l,
      eventStartsAt: "2026-11-16T19:00:00.000Z",
      eventLockAt: "2026-11-16T19:00:00.000Z",
    });
    const lines = {
      meeting: [
        line("ana", "100m", 30),
        line("bob", "100m", 20),
        later(line("ana", "long", 21)),
        later(line("bob", "long", 42)),
        later(line("cid", "long", 7)),
        later(line("dan", "long", 0)),
      ],
    };
    const league: MomentLeague = {
      ...friends,
      members: ["ana", "bob", "cid", "dan"].map((userId) => ({ userId })),
      jokerPlays: [
        {
          userId: "ana",
          eventId: "long",
          joker: "sabotage",
          target: "bob",
          playedAt: "2026-11-16T10:00:00Z",
        },
        {
          userId: "dan",
          eventId: "long",
          joker: "sabotage",
          target: "bob",
          playedAt: "2026-11-16T11:00:00Z",
        },
        { userId: "cid", eventId: "long", joker: "mirror" },
      ],
    };
    const { repository, published } = store([league]);

    // When the admin's computation publishes the moments
    await publishLeagueMoments({ moments: repository, ranking: ranking(lines) }).execute({
      competitionSlug: "meeting",
    });

    // Then the feed tells who sabotaged whom (42 → 21), the mirror (Ana's 21 + 5) and Dan's miss
    const told = (published.get("friends") ?? []).filter((m) =>
      ["sabotage", "mirror", "sabotage_missed"].includes(m.kind),
    );
    expect(told).toEqual([
      {
        key: "mirror:long:cid",
        kind: "mirror",
        userId: "cid",
        otherUserId: "ana",
        eventId: "long",
        leaderPoints: 21,
        points: 26,
      },
      {
        key: "sabotage_missed:long:dan",
        kind: "sabotage_missed",
        userId: "dan",
        otherUserId: "bob",
        eventId: "long",
      },
      {
        key: "sabotage:long:ana",
        kind: "sabotage",
        userId: "ana",
        otherUserId: "bob",
        eventId: "long",
        before: 42,
        points: 21,
      },
    ]);
  });

  it("refuses a player who is not an admin", async () => {
    const { repository } = store([friends], { admin: false });
    await expect(
      publishLeagueMoments({ moments: repository, ranking: ranking({}) }).execute({
        competitionSlug: "meeting",
      }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });

  it("shows an empty feed to someone outside the league", async () => {
    const { repository } = store([friends], { viewer: "cid" });
    expect(await getLeagueFeed({ moments: repository }).execute({ leagueId: "friends" })).toEqual(
      [],
    );
  });
});
