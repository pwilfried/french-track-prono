import { describe, expect, it } from "vitest";

import type { PickableAthlete } from "@/domain/national-team-picks";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import type { LeagueMateTeam, NationalTeamLeague, NationalTeamRepository } from "./national-team";
import {
  bestLeague,
  getNationalTeamMate,
  getNationalTeamPodium,
  getNationalTeamRankingPage,
  NATIONAL_TEAM_LINES_MAX,
} from "./national-team-ranking";

const friends: NationalTeamLeague = { leagueId: "L", name: "Les Potes", rank: 2, players: 4 };

const athlete = (athleteId: string): PickableAthlete => ({
  athleteId,
  name: athleteId,
  gender: "F",
  disciplines: [],
});

/** `players` ranked, the reader last; « L » is their only league. */
function fake(players: number, mate: LeagueMateTeam | null = null) {
  const asked: unknown[] = [];
  const nationalTeams: Pick<NationalTeamRepository, "ranking" | "leagues" | "teamOf" | "find"> = {
    leagues: async () => [friends],
    ranking: async (_, query) => {
      asked.push(query);
      const lines = Array.from({ length: players }, (_, i) => ({
        line: i + 1,
        rank: i + 1,
        pseudo: `J${i + 1}`,
        outfit: DEFAULT_OUTFIT,
        points: players - i,
        isMe: i === players - 1,
        playerId: null,
      }));
      return {
        players,
        lines: lines.filter(
          (l) => l.isMe || (l.line > query.offset && l.line <= query.offset + query.limit),
        ),
      };
    },
    teamOf: async () => mate,
    find: async () => ({ picks: [athlete("a"), athlete("b")] }) as never,
  };
  return { nationalTeams, asked };
}

describe("getNationalTeamRankingPage (#2344)", () => {
  const read = (players: number, leagueId: string | null, shown: number) => {
    const ports = fake(players);
    return getNationalTeamRankingPage(ports)
      .execute({ competitionSlug: "mondiaux", leagueId, shown })
      .then((page) => ({ ...page, asked: ports.asked }));
  };

  it("cuts a long list, and always keeps the reader's line", async () => {
    const page = await read(120, null, 50);
    expect(page.ranking.lines).toHaveLength(51);
    expect(page.ranking.lines.at(-1)).toMatchObject({ line: 120, isMe: true });
    expect(page.more).toBe(100);
    expect((await read(120, null, 100)).more).toBe(150);
    expect((await read(120, null, 150)).more).toBeNull();
    expect((await read(50, null, 50)).more).toBeNull();
  });

  it("brings an absurd number of lines back to the bounds", async () => {
    for (const shown of [Number.NaN, -3, 0, 1.5]) {
      expect((await read(10, null, shown)).asked).toEqual([
        { leagueId: null, offset: 0, limit: 50 },
      ]);
    }
    const all = await read(5000, null, 1e9);
    expect(all.asked).toEqual([{ leagueId: null, offset: 0, limit: NATIONAL_TEAM_LINES_MAX }]);
    expect(all.more).toBeNull();
  });

  it("reads one of the player's leagues, every player for any other", async () => {
    const mine = await read(4, "L", 50);
    expect(mine.league).toEqual(friends);
    expect(mine.asked).toEqual([{ leagueId: "L", offset: 0, limit: 50 }]);
    const other = await read(4, "not-mine", 50);
    expect(other.league).toBeNull();
    expect(other.asked).toEqual([{ leagueId: null, offset: 0, limit: 50 }]);
  });
});

describe("getNationalTeamPodium (#2344)", () => {
  it("reads the first three and the reader", async () => {
    const { ranking } = await getNationalTeamPodium(fake(10)).execute({
      competitionSlug: "mondiaux",
    });
    expect(ranking.lines.map((l) => l.line)).toEqual([1, 2, 3, 10]);
  });
});

describe("bestLeague (#2344)", () => {
  const league = (name: string, rank: number | null, players: number) => ({
    leagueId: name,
    name,
    rank,
    players,
  });
  it("names the league with the best place, the largest on a tie", () => {
    expect(
      bestLeague([league("a", 5, 90), league("b", 2, 4), league("c", 2, 9), league("d", null, 9)])
        ?.name,
    ).toBe("c");
  });
  it("names none where the player is alone or not ranked", () => {
    expect(bestLeague([league("a", 1, 1), league("b", null, 9)])).toBeNull();
  });
});

describe("getNationalTeamMate (#2344)", () => {
  const input = { competitionSlug: "mondiaux", leagueId: "L", playerId: "bob" };
  it("compares the team of a league mate with the player's own", async () => {
    const mate = { pseudo: "Bob", outfit: DEFAULT_OUTFIT, picks: [athlete("c"), athlete("b")] };
    expect(await getNationalTeamMate(fake(4, mate)).execute(input)).toEqual({
      pseudo: "Bob",
      outfit: DEFAULT_OUTFIT,
      common: [athlete("b")],
      theirs: [athlete("c")],
      mine: [athlete("a")],
    });
  });
  it("is nothing when the team is not readable", async () => {
    expect(await getNationalTeamMate(fake(4)).execute(input)).toBeNull();
  });
});
