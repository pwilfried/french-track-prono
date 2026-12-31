import { describe, expect, it } from "vitest";

import { cardToShare } from "@/domain/evening-card";
import type { EventSummary } from "@/domain/event";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { getMyEveningCard } from "./evening-card";
import type { EventReader } from "./list-events";
import type { LeagueMember } from "./leagues";
import type { RankingPageRepository } from "./ranking-page";
import type { RankingLine, RankingRepository } from "./rankings";

// 19:00 UTC = 21:00 in Paris in August: the evening of the 13th.
const TONIGHT = "2026-08-13T19:00:00.000Z";
const LAST_WEEK = "2026-08-06T19:00:00.000Z";

const line = (
  userId: string,
  eventId: string,
  points: number,
  eventStartsAt = TONIGHT,
  perfect = false,
): RankingLine => ({
  userId,
  pseudo: userId.toUpperCase(),
  outfit: { ...DEFAULT_OUTFIT, number: userId === "ana" ? 27 : 8, color: "blue" },
  points,
  reasons: perfect ? [{ kind: "perfect_podium" }] : [],
  eventId,
  eventStartsAt,
});

const event = (id: string, discipline: string, startsAt = TONIGHT): EventSummary => ({
  id,
  slug: id,
  discipline,
  gender: "F",
  startsAt,
  lockAt: startsAt,
  isFeatured: false,
  status: "finished",
  round: "final",
});

/** Ana's line of « Général » over the competition « c », as the database ranks it. */
const generalOf = (lines: RankingLine[]): RankingPageRepository => ({
  page: async ({ competitionSlugs }) => {
    const totals = new Map<string, number>();
    for (const l of competitionSlugs.includes("c") ? lines : []) {
      totals.set(l.userId, (totals.get(l.userId) ?? 0) + l.points);
    }
    const mine = totals.get("ana");
    if (mine === undefined) return { players: totals.size, lines: [] };
    const rank = 1 + [...totals.values()].filter((p) => p > mine).length;
    const me = {
      line: rank,
      rank,
      pseudo: "ANA",
      outfit: { ...DEFAULT_OUTFIT, number: 27, color: "blue" as const },
      club: null,
      clubId: null,
      points: mine,
      perfectPodiums: 0,
      winnersFound: 0,
      change: null,
      isMe: true,
    };
    return { players: totals.size, lines: [me] };
  },
  clubs: async () => [],
});

/** Fakes: the score lines and the events of one competition « c », a league « l1 ». */
function world(input: {
  lines: RankingLine[];
  events: EventSummary[];
  members?: LeagueMember[] | null;
  plays?: { userId: string; eventId: string; joker: "double" }[];
}) {
  const ranking: RankingRepository = {
    competitionLines: async (_slug, userIds) =>
      input.lines.filter((l) => !userIds || userIds.includes(l.userId)),
  };
  const events: EventReader = {
    listByCompetition: async () => input.events,
    findBySlug: async () => null,
  };
  return getMyEveningCard({
    ranking,
    events,
    pages: generalOf(input.lines),
    leagues: { members: async () => input.members ?? null },
    jokers: { plays: async () => input.plays ?? [] },
  });
}

const member = (userId: string): LeagueMember => ({
  userId,
  pseudo: userId.toUpperCase(),
  outfit: { ...DEFAULT_OUTFIT, number: 8, color: "blue" },
});

const query = {
  userId: "ana",
  pseudo: "Démo Gazelle",
  bib: { number: 27, color: "blue" as const },
  today: "2026-08-14",
  competitions: [{ slug: "c", name: "Championnats démo", seasonSlugs: ["c"] }],
  leagues: [] as { id: string; name: string; competitionSlugs: string[] }[],
};

describe("getMyEveningCard", () => {
  it("offers no card after an evening without any prediction", async () => {
    // given Bob scored tonight but Ana predicted nothing
    const card = await world({
      lines: [line("bob", "e1", 10)],
      events: [event("e1", "100 m")],
    }).execute(query);

    // then nothing is offered to Ana
    expect(card).toBeNull();
  });

  it("offers no card when the last evening with a prediction is long gone", async () => {
    const card = await world({
      lines: [line("ana", "old", 10, LAST_WEEK)],
      events: [event("old", "100 m", LAST_WEEK)],
    }).execute(query);
    expect(card).toBeNull();
  });

  it("adds up the player's evening, with the general rank when no league counts it", async () => {
    // given Ana's two finals tonight and one last week
    const card = await world({
      lines: [
        line("ana", "e1", 4),
        line("ana", "e2", 0),
        line("ana", "old", 9, LAST_WEEK),
        line("bob", "e1", 12),
      ],
      events: [event("e1", "Poids"), event("e2", "Longueur"), event("old", "100 m", LAST_WEEK)],
    }).execute(query);

    // then the card shows tonight only, her own points, the competition, her place in « Général »
    // (the season so far: 13 points against 12)
    expect(card).toMatchObject({
      day: "2026-08-13",
      competition: "Championnats démo",
      pseudo: "Démo Gazelle",
      total: 4,
      place: { league: null, rank: 1, rankBefore: null, ahead: null },
    });
    expect(card?.board.finals.map((f) => [f.discipline, f.points])).toEqual([
      ["Poids", 4],
      ["Longueur", 0],
    ]);
    expect(card?.best?.discipline).toBe("Poids");
  });

  it("writes the true date of a final run at 2 am, in the evening of the day before (#3054)", async () => {
    // given a final at 02:00 in Paris on the 14th, read later that morning
    const night = "2026-08-14T00:00:00.000Z";
    const card = await world({
      lines: [line("ana", "e1", 12, night)],
      events: [event("e1", "100 m", night)],
    }).execute(query);

    // then it is dated the 14th, and its evening is the 13th: already over on the 14th
    expect(card).toMatchObject({ day: "2026-08-14", evening: "2026-08-13" });
  });

  it("shows the place in the league with the move over the evening and the joker played", async () => {
    // given Bob led Ana last week; tonight Ana doubles her 100 m with a perfect podium
    const card = await world({
      lines: [
        line("bob", "old", 10, LAST_WEEK),
        line("ana", "old", 2, LAST_WEEK),
        { ...line("ana", "e1", 6, TONIGHT, true), jokers: { double: 12 } },
        line("bob", "e1", 1),
      ],
      events: [event("e1", "100 m"), event("old", "Poids", LAST_WEEK)],
      members: [member("ana"), member("bob")],
      plays: [{ userId: "ana", eventId: "e1", joker: "double" }],
    }).execute({
      ...query,
      leagues: [{ id: "l1", name: "Les Pointes du Mardi", competitionSlugs: ["c"] }],
    });

    // then the points are the league's, the joker shows, Ana went from 2nd to 1st
    expect(card?.total).toBe(12);
    expect(card?.board.finals[0]).toMatchObject({ joker: "double", perfect: true, points: 12 });
    expect(card?.place).toEqual({
      league: "Les Pointes du Mardi",
      rank: 1,
      rankBefore: 2,
      ahead: null,
    });
  });

  it("tells who is just ahead and by how many points, for the home recap only", async () => {
    const card = await world({
      lines: [line("ana", "e1", 3), line("bob", "e1", 12)],
      events: [event("e1", "100 m")],
      members: [member("ana"), member("bob")],
    }).execute({
      ...query,
      leagues: [{ id: "l1", name: "Ligue démo", competitionSlugs: ["c"] }],
    });
    expect(card?.place?.ahead).toEqual({ pseudo: "BOB", gap: 9 });
    expect(JSON.stringify(cardToShare(card!))).not.toContain("BOB");
  });

  it("never carries another player's pseudo outside a league", async () => {
    const card = await world({
      lines: [line("ana", "e1", 3), line("bob", "e1", 12)],
      events: [event("e1", "100 m")],
      members: [member("ana"), member("bob")],
    }).execute(query);
    expect(JSON.stringify(card)).not.toContain("BOB");
  });

  it("skips a league it cannot read and keeps the evening", async () => {
    const card = await world({
      lines: [line("ana", "e1", 3)],
      events: [event("e1", "100 m")],
      members: null,
    }).execute({
      ...query,
      leagues: [{ id: "gone", name: "Ligue démo", competitionSlugs: ["c"] }],
    });
    expect(card?.total).toBe(3);
    expect(card?.place?.league).toBeNull();
  });

  it("has no place for a player the general ranking leaves out", async () => {
    // given a season without any of Ana's competitions in the general ranking
    const card = await world({
      lines: [line("ana", "e1", 3)],
      events: [event("e1", "100 m")],
    }).execute({
      ...query,
      competitions: [{ slug: "c", name: "Championnats démo", seasonSlugs: [] }],
    });
    expect(card?.place).toBeNull();
  });
});
