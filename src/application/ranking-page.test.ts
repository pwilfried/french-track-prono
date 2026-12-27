import { describe, expect, it } from "vitest";

import { MIN_FAMILY_PLAYERS } from "@/domain/family-ranking";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import {
  getClubStandings,
  getFamilyRankingPage,
  getGeneralRankingPage,
  getMyRankingPlace,
  RANKING_PAGE_SIZE,
  type RankedLine,
  type RankingPageQuery,
  type RankingPageRepository,
} from "./ranking-page";

const ranked = (line: number, pseudo: string, points: number, isMe = false): RankedLine => ({
  line,
  rank: line,
  pseudo,
  outfit: { ...DEFAULT_OUTFIT, number: 7, color: "blue" },
  club: null,
  clubId: null,
  points,
  perfectPodiums: 0,
  winnersFound: 0,
  change: null,
  isMe,
});

// Application tests do not import the infra layer: a few lines of fake are enough here. The
// database ranks the players; this fake gives `players` players, `me` among them, and keeps the
// queries asked. Like ranking_page, whose bounds are Postgres `int`, it refuses an offset past them.
const INT_MAX = 2 ** 31 - 1;
const pages = (
  players: number,
  me?: number,
): RankingPageRepository & { asked: RankingPageQuery[] } => {
  const asked: RankingPageQuery[] = [];
  return {
    asked,
    async page(query) {
      asked.push(query);
      if (query.offset + query.limit > INT_MAX) throw new Error("integer out of range");
      const lines: RankedLine[] = [];
      for (let i = query.offset + 1; i <= Math.min(players, query.offset + query.limit); i++) {
        lines.push(ranked(i, `P${i}`, 1000 - i, i === me));
      }
      if (me && !lines.some((l) => l.isMe)) lines.push(ranked(me, `P${me}`, 1000 - me, true));
      return { players, lines };
    },
    async clubs() {
      return [
        {
          clubId: "x",
          name: "Club X",
          players: 3,
          average: 6.7,
          rank: 1,
          members: [
            { pseudo: "Ana", points: 15, isMe: false },
            { pseudo: "Bob", points: 4, isMe: true },
            { pseudo: "Cyd", points: 1, isMe: false },
          ],
        },
      ];
    },
  };
};

describe("a player opens the general ranking of 1 000 players", () => {
  it("asks for one page of players only, and finds their own line far down", async () => {
    // given 1 000 ranked players, the reader 731st
    const repository = pages(1000, 731);
    // when the first page is read
    const shown = await getGeneralRankingPage({ pages: repository }).execute({
      competitionSlugs: ["s1", "s2"],
      previousSlugs: ["s1"],
      userId: "my-id",
    });
    // then one page was asked, and the reader's line came with it, known by their id
    expect(repository.asked).toEqual([
      {
        competitionSlugs: ["s1", "s2"],
        previousSlugs: ["s1"],
        offset: 0,
        limit: RANKING_PAGE_SIZE,
      },
    ]);
    expect(shown).toMatchObject({ players: 1000, page: 1, pages: 20 });
    expect(shown.rows).toHaveLength(RANKING_PAGE_SIZE + 1);
    expect(shown.rows.at(-1)).toMatchObject({ userId: "my-id", pseudo: "P731", line: 731 });
    // the others are known by their pseudo, never an id
    expect(shown.rows[0]).toMatchObject({ userId: "P1", pseudo: "P1", rank: 1, line: 1 });
  });

  it("lists the page, then the reader and their neighbours, not the player kept for « Ta place »", async () => {
    // given the database read the page, the reader 731st, two neighbours on each side, and the
    // last player ranked ahead of them, further up (tied players)
    const repository: RankingPageRepository = {
      ...pages(0),
      page: async () => ({
        players: 1000,
        lines: [
          ranked(1, "P1", 999),
          ranked(2, "P2", 998),
          ranked(700, "P700", 300),
          ranked(729, "P729", 270),
          ranked(730, "P730", 270),
          ranked(731, "P731", 270, true),
          ranked(732, "P732", 269),
          ranked(733, "P733", 268),
        ],
      }),
    };
    const shown = await getGeneralRankingPage({ pages: repository }).execute({
      competitionSlugs: ["s1"],
      userId: "my-id",
    });
    expect(shown.rows.map((r) => r.line)).toContain(700);
    expect(shown.listed.map((r) => r.line)).toEqual([1, 2, 729, 730, 731, 732, 733]);
  });

  it("reads the page asked", async () => {
    const repository = pages(1000);
    const shown = await getGeneralRankingPage({ pages: repository }).execute({
      competitionSlugs: ["s1"],
      page: 3,
    });
    expect(repository.asked[0]).toMatchObject({ offset: 2 * RANKING_PAGE_SIZE });
    expect(shown.page).toBe(3);
    expect(shown.rows[0]!.line).toBe(2 * RANKING_PAGE_SIZE + 1);
  });

  it("shows the last page when the page asked is past it", async () => {
    const repository = pages(120);
    const shown = await getGeneralRankingPage({ pages: repository }).execute({
      competitionSlugs: ["s1"],
      page: 9,
    });
    expect(shown).toMatchObject({ page: 3, pages: 3 });
    expect(shown.rows.map((r) => r.line)).toEqual(Array.from({ length: 20 }, (_, i) => 101 + i));
  });

  it("shows the last page when the page asked is beyond what the database can count", async () => {
    // given a visitor who types ?page=99999999 (break-check v0.56, #1861)
    const repository = pages(120);
    // when that page is read
    const shown = await getGeneralRankingPage({ pages: repository }).execute({
      competitionSlugs: ["s1"],
      page: 99_999_999,
    });
    // then the last page shows, not the error of an offset out of range
    expect(shown).toMatchObject({ page: 3, pages: 3 });
  });

  it("starts on the first page when the page asked makes no sense", async () => {
    for (const page of [0, -2, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const repository = pages(10);
      const shown = await getGeneralRankingPage({ pages: repository }).execute({
        competitionSlugs: ["s1"],
        page,
      });
      expect(shown.page).toBe(1);
      expect(repository.asked).toHaveLength(1);
    }
  });

  it("gives a visitor no line of their own", async () => {
    const shown = await getGeneralRankingPage({ pages: pages(3, 2) }).execute({
      competitionSlugs: ["s1"],
    });
    // no reader id: the line is known by its pseudo
    expect(shown.rows.map((r) => r.userId)).toEqual(["P1", "P2", "P3"]);
  });
});

describe("a player looks at the ranking of the cheetahs", () => {
  const families = (players: number) => ({ counts: async () => ({ guepard: players }) });

  it("ranks only the players of the family who agreed", async () => {
    const repository = pages(5);
    const shown = await getFamilyRankingPage({
      pages: repository,
      families: families(MIN_FAMILY_PLAYERS),
    }).execute({ animal: "guepard", competitionSlugs: ["s1"] });
    expect(repository.asked[0]).toMatchObject({ family: "guepard", offset: 0 });
    expect(shown.players).toBe(MIN_FAMILY_PLAYERS);
    expect(shown.ranking?.rows).toHaveLength(5);
  });

  it("waits for enough players before showing a ranking, without reading the points", async () => {
    const repository = pages(3);
    const shown = await getFamilyRankingPage({
      pages: repository,
      families: families(MIN_FAMILY_PLAYERS - 1),
    }).execute({ animal: "guepard", competitionSlugs: ["s1"] });
    expect(shown).toEqual({ animal: "guepard", players: MIN_FAMILY_PLAYERS - 1, ranking: null });
    expect(repository.asked).toEqual([]);
  });
});

describe("a player looks at the club ranking", () => {
  it("gets the clubs added up, their own line known by their id", async () => {
    const shown = await getClubStandings({ pages: pages(0) }).execute({
      competitionSlugs: ["s1"],
      userId: "my-id",
    });
    expect(shown.map((c) => [c.clubId, c.name, c.players, c.average, c.rank])).toEqual([
      ["x", "Club X", 3, 6.7, 1],
    ]);
    expect(shown[0]!.members).toEqual([
      { userId: "Ana", pseudo: "Ana", points: 15 },
      { userId: "my-id", pseudo: "Bob", points: 4 },
      { userId: "Cyd", pseudo: "Cyd", points: 1 },
    ]);
  });
});

describe("a player looks at their place in each season", () => {
  it("reads their rank and points alone, without a page of other players", async () => {
    // Given 1 000 players, the reader 412th
    const repository = pages(1000, 412);

    // When their place is read
    const place = await getMyRankingPlace({ pages: repository }).execute({
      competitionSlugs: ["a", "b"],
    });

    // Then it is their line, with no page asked
    expect(place).toEqual({ rank: 412, points: 588, players: 1000 });
    expect(repository.asked).toEqual([{ competitionSlugs: ["a", "b"], offset: 0, limit: 0 }]);
  });

  it("gives no place to a player who did not play the season", async () => {
    const place = await getMyRankingPlace({ pages: pages(1000) }).execute({
      competitionSlugs: ["a"],
    });
    expect(place).toBeNull();
  });

  it("reads nothing for a season without any competition", async () => {
    const repository = pages(1000, 3);
    const place = await getMyRankingPlace({ pages: repository }).execute({ competitionSlugs: [] });
    expect(place).toBeNull();
    expect(repository.asked).toEqual([]);
  });
});
