import { describe, expect, it } from "vitest";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { UseCaseError } from "./errors";
import {
  dismissPodiumFlag,
  excludeFromRanking,
  getPodiumFlags,
  prepareRankingExclusion,
  type PodiumFlag,
  type RankingExclusionRepository,
} from "./ranking-exclusions";
import type { RankingLine, RankingRepository } from "./rankings";
import type { SeasonFacts, TrophyRepository } from "./trophies";

const SEASON = 2027;
const MEETING = "meeting-2027";

const line = (userId: string, points: number): RankingLine => ({
  userId,
  pseudo: userId.toUpperCase(),
  outfit: { ...DEFAULT_OUTFIT, number: 1, color: "blue" },
  points,
  reasons: [],
  eventId: `100m-${userId}`,
  eventStartsAt: "2027-06-12T18:00:00.000Z",
  eventLockAt: "2027-06-12T17:00:00.000Z",
  competitionSlug: MEETING,
});

const member = (userId: string) => ({ userId, joinedAt: "2027-01-01T00:00:00.000Z" });

/** The league L (max, leo, ines, nina, tom, hugo) and a fair player out of it, sam. */
const facts = (exclusions: SeasonFacts["exclusions"] = []): SeasonFacts => ({
  witnessId: null,
  competitions: [{ slug: MEETING, endsOn: "2027-06-14" }],
  leagues: [
    {
      id: "L",
      name: "Les Foulées du jeudi",
      members: ["max", "leo", "ines", "nina", "tom", "hugo"].map(member),
      competitions: [{ slug: MEETING, endsOn: "2027-06-14", addedAt: null }],
      families: [],
    },
  ],
  manager: [],
  exclusions,
});

const LINES = [
  line("max", 50),
  line("nina", 40),
  line("tom", 30),
  line("leo", 25),
  line("ines", 20),
  line("hugo", 10),
  line("sam", 60),
];

const FLAG: PodiumFlag = {
  leagueId: "L",
  leagueName: "Les Foulées du jeudi",
  season: SEASON,
  players: [
    { userId: "ines", pseudo: "INES" },
    { userId: "leo", pseudo: "LEO" },
    { userId: "max", pseudo: "MAX" },
  ],
  sameEvents: 9,
  events: 9,
  sameDay: true,
};

/** A recorder of the exclusion port: what the admin asked, the flags given back. */
function exclusionPort(flags: PodiumFlag[] = [FLAG]) {
  const calls: unknown[] = [];
  const port: RankingExclusionRepository = {
    async podiumFlags() {
      return flags;
    },
    async dismissFlag(input) {
      calls.push(["dismiss", input]);
      return "line-1";
    },
    async exclude(input) {
      calls.push(["exclude", input]);
      return "line-2";
    },
  };
  return { port, calls };
}

const trophies = (seasonFacts: SeasonFacts) =>
  ({ seasonFacts: async () => seasonFacts }) as unknown as TrophyRepository;

const ranking: RankingRepository = {
  async competitionLines(slug) {
    return LINES.filter((l) => l.competitionSlug === slug).map((l) => ({ ...l }));
  },
};

const prepare = (seasonFacts = facts(), flags?: PodiumFlag[]) =>
  prepareRankingExclusion({
    exclusions: exclusionPort(flags).port,
    trophies: trophies(seasonFacts),
    ranking,
  });

describe("preparing the exclusion of a cheater (#1316)", () => {
  it("shows the podium made again without the player and their linked accounts", async () => {
    // Given Max, 1st of the league, flagged with Léo (4th) and Inès (5th)
    // When the admin prepares their exclusion with the linked accounts
    const plan = await prepare().execute({ season: SEASON, userId: "max", linked: true });

    // Then Nina, Tom and Hugo (6th) make the podium
    expect(plan.chosen).toMatchObject({ leagueId: "L", rank: 1, players: 6 });
    expect(plan.excluded.map((p) => p.userId)).toEqual(["max", "ines", "leo"]);
    expect(plan.preview.after.map((p) => [p.userId, p.rank, p.rankBefore])).toEqual([
      ["nina", 1, 2],
      ["tom", 2, 3],
      ["hugo", 3, 6],
    ]);
    expect(plan.pseudos.hugo).toBe("HUGO");
  });

  it("excludes the player alone when the linked accounts are left", async () => {
    const plan = await prepare().execute({ season: SEASON, userId: "max", linked: false });

    expect(plan.excluded.map((p) => p.userId)).toEqual(["max"]);
    expect(plan.linked.map((p) => p.userId)).toEqual(["ines", "leo"]);
    expect(plan.preview.after.map((p) => p.userId)).toEqual(["nina", "tom", "leo"]);
  });

  it("offers each league of the player and the general ranking, with their rank there", async () => {
    const plan = await prepare().execute({ season: SEASON, userId: "max", linked: false });

    expect(plan.choices).toEqual([
      { leagueId: "L", name: "Les Foulées du jeudi", rank: 1, players: 6 },
      { leagueId: null, name: "", rank: 2, players: 7 },
    ]);
  });

  it("previews the general ranking when the admin picks it", async () => {
    const plan = await prepare().execute({
      season: SEASON,
      userId: "max",
      leagueId: null,
      linked: false,
    });

    expect(plan.chosen.leagueId).toBeNull();
    expect(plan.preview.after.map((p) => p.userId)).toEqual(["sam", "nina", "tom"]);
  });

  it("leaves out of the ranking the players already excluded from it", async () => {
    const plan = await prepare(facts([{ userId: "nina", leagueId: "L" }])).execute({
      season: SEASON,
      userId: "max",
      linked: false,
    });

    expect(plan.preview.before.map((p) => p.userId)).toEqual(["max", "tom", "leo"]);
    expect(plan.choices[0]).toMatchObject({ players: 5 });
  });

  it("offers no ranking the player is already out of", async () => {
    const already = facts([
      { userId: "max", leagueId: "L" },
      { userId: "max", leagueId: null },
    ]);

    await expect(
      prepare(already).execute({ season: SEASON, userId: "max", linked: false }),
    ).rejects.toEqual(new UseCaseError("RANKING_ALREADY_EXCLUDED"));
  });

  it("names no linked account when nobody flagged the player", async () => {
    const plan = await prepare(facts(), []).execute({
      season: SEASON,
      userId: "max",
      linked: true,
    });

    expect(plan.flag).toBeNull();
    expect(plan.excluded.map((p) => p.userId)).toEqual(["max"]);
  });

  it("refuses a player unknown to the season", async () => {
    await expect(
      prepare(facts(), []).execute({ season: SEASON, userId: "ghost", linked: false }),
    ).rejects.toEqual(new UseCaseError("RANKING_EXCLUSION_INVALID"));
  });
});

describe("excluding and keeping a podium (#1316)", () => {
  it("excludes the players with a ready reason and gives the line to undo", async () => {
    const { port, calls } = exclusionPort();

    const line = await excludeFromRanking({ exclusions: port }).execute({
      userIds: ["max", "leo", "max"],
      leagueId: "L",
      season: SEASON,
      reason: "multi_account",
    });

    expect(line).toBe("line-2");
    expect(calls).toEqual([
      [
        "exclude",
        { userIds: ["max", "leo"], leagueId: "L", season: SEASON, reason: "multi_account" },
      ],
    ]);
  });

  it.each([
    ["a reason outside the ready ones", { reason: "he cheats" }],
    ["nobody", { userIds: [] }],
    ["more than 10 accounts", { userIds: Array.from({ length: 11 }, (_, i) => `u${i}`) }],
    ["a season out of bounds", { season: 1900 }],
  ])("refuses %s", async (_, over) => {
    const { port, calls } = exclusionPort();
    await expect(
      excludeFromRanking({ exclusions: port }).execute({
        userIds: ["max"],
        leagueId: "L",
        season: SEASON,
        reason: "other",
        ...over,
      }),
    ).rejects.toEqual(new UseCaseError("RANKING_EXCLUSION_INVALID"));
    expect(calls).toEqual([]);
  });

  it("keeps the podium of a flagged group as it is", async () => {
    const { port, calls } = exclusionPort();

    const line = await dismissPodiumFlag({ exclusions: port }).execute({
      leagueId: "L",
      season: SEASON,
      userIds: ["max", "leo"],
    });

    expect(line).toBe("line-1");
    expect(calls).toEqual([
      ["dismiss", { leagueId: "L", season: SEASON, userIds: ["max", "leo"] }],
    ]);
  });

  it("refuses to keep a group of one account", async () => {
    const { port } = exclusionPort();
    await expect(
      dismissPodiumFlag({ exclusions: port }).execute({
        leagueId: "L",
        season: SEASON,
        userIds: ["max", "max"],
      }),
    ).rejects.toEqual(new UseCaseError("RANKING_EXCLUSION_INVALID"));
  });

  it("reads the flags of a season", async () => {
    const { port } = exclusionPort();
    expect(await getPodiumFlags({ exclusions: port }).execute({ season: SEASON })).toEqual([FLAG]);
  });
});
