import { describe, expect, it } from "vitest";

import { managerStandings } from "@/domain/manager-championship";

import { UseCaseError } from "./errors";
import {
  getFirstLegResult,
  getManagerMatchday,
  getManagerStandings,
  type ManagerSeasonData,
  type ManagerSeasonRepository,
} from "./manager-championship";
import type { ManagerLeagueFile, ManagerLeagueRepository } from "./manager-leagues";

const participant = (userId: string, number: number) => ({
  userId,
  pseudo: `Joueur ${userId}`,
  bib: { number, color: "blue" as const },
});

/**
 * A league of four players (zoe signed in): matchdays 1 to 6 head-to-heads on competitions c1 to
 * c6, matchday 7 a bonus one on c7. Matchday 1 is scored: zoe 900 – 700 max, ali 650 – 650 bea.
 */
function world(
  options: {
    scores?: ManagerSeasonData["scores"];
    started?: boolean;
    legs?: 1 | 2 | null;
    gone?: string;
    honours?: ManagerSeasonData["honours"];
  } = {},
) {
  const league = {
    id: "L",
    name: "Ligue des copains",
    mercato: { legs: options.legs ?? null },
    participants: [
      participant("zoe", 7),
      participant("max", 12),
      participant("ali", 3),
      participant("bea", 99),
    ].filter((p) => p.userId !== options.gone),
  } as unknown as ManagerLeagueFile;
  const managerLeagues: Pick<ManagerLeagueRepository, "find"> = {
    find: async (id) => (id === "L" ? league : null),
  };
  const round = (r: number, home: string, away: string) => ({ round: r, home, away });
  const data: ManagerSeasonData = {
    matchdays: [
      ...[1, 2, 3, 4, 5, 6].map((r) => ({
        round: r,
        competitionId: `c${r}`,
        competitionName: `Meeting ${r}`,
        bonus: false,
      })),
      { round: 7, competitionId: "c7", competitionName: "Meeting 7", bonus: true },
    ],
    fixtures: [
      round(1, "ali", "bea"),
      round(1, "zoe", "max"),
      round(2, "bea", "zoe"),
      round(2, "max", "ali"),
      round(3, "zoe", "ali"),
      round(3, "bea", "max"),
    ],
    scores: options.scores ?? [
      { competitionId: "c1", userId: "zoe", total: 900 },
      { competitionId: "c1", userId: "max", total: 700 },
      { competitionId: "c1", userId: "ali", total: 650 },
      { competitionId: "c1", userId: "bea", total: 650 },
      // A bonus matchday brings Manager points, never championship points.
      { competitionId: "c7", userId: "max", total: 5000 },
    ],
    ...(options.honours ? { honours: options.honours } : {}),
  };
  const season: ManagerSeasonRepository = {
    season: async () =>
      options.started === false ? { matchdays: [], fixtures: [], scores: [] } : data,
  };
  return { managerLeagues, season, userId: "zoe" };
}

describe("getManagerMatchday", () => {
  it("shows a scored matchday with each head-to-head result, the player's first", async () => {
    // Given matchday 1 is scored
    // When zoe opens it
    const view = await getManagerMatchday(world()).execute({ leagueId: "L", round: 1 });

    // Then she sees her win first, then the draw
    expect(view).toMatchObject({
      leagueName: "Ligue des copains",
      round: 1,
      competitionName: "Meeting 1",
      state: "played",
      leg: "first",
    });
    expect(
      view.duels.map((d) => [
        d.home.userId,
        d.away.userId,
        d.homeScore,
        d.awayScore,
        d.result,
        d.mine,
      ]),
    ).toEqual([
      ["zoe", "max", 900, 700, "home", true],
      ["ali", "bea", 650, 650, "draw", false],
    ]);
  });

  it("tells how the player's head-to-head ended on each scored matchday", async () => {
    // Given matchday 1 is scored (zoe wins) and the others are not
    // When zoe opens the calendar
    const view = await getManagerMatchday(world()).execute({ leagueId: "L", round: 1 });

    // Then only matchday 1 carries her result
    expect(view.matchdays[0]).toMatchObject({ round: 1, mine: "win" });
    expect(view.matchdays.slice(1).every((m) => m.mine === null)).toBe(true);
  });

  it("never marks a win or a loss on a bonus matchday, whatever the player scored", async () => {
    // Given zoe scored far more than anyone on the bonus matchday 7
    const scores = [
      { competitionId: "c7", userId: "zoe", total: 9000 },
      { competitionId: "c7", userId: "max", total: 10 },
    ];

    // When she opens it
    const view = await getManagerMatchday(world({ scores })).execute({ leagueId: "L", round: 7 });

    // Then no head-to-head and no result: a bonus matchday has no duel to win
    expect(view.duels).toEqual([]);
    expect(view.matchdays.find((m) => m.round === 7)).toMatchObject({ state: "bonus", mine: null });
  });

  it("marks no result before the competition of the matchday is scored", async () => {
    // Given no competition has its Manager scores yet (provisional ones never reach the season)
    // When zoe opens matchday 1, which she plays against max
    const view = await getManagerMatchday(world({ scores: [] })).execute({
      leagueId: "L",
      round: 1,
    });

    // Then it is upcoming, with no score, no result and no « gagné / perdu »
    expect(view.state).toBe("upcoming");
    expect(view.duels.every((d) => d.result === null && d.homeScore === null)).toBe(true);
    expect(view.matchdays.every((m) => m.mine === null)).toBe(true);
  });

  it("opens the first matchday not played yet when no round is asked", async () => {
    const view = await getManagerMatchday(world()).execute({ leagueId: "L" });

    expect(view.round).toBe(2);
    expect(view.state).toBe("upcoming");
    expect(view.duels.map((d) => [d.home.pseudo, d.homeScore, d.result])).toEqual([
      ["Joueur bea", null, null],
      ["Joueur max", null, null],
    ]);
  });

  it("lists every matchday with its state, the bonus one apart", async () => {
    const view = await getManagerMatchday(world()).execute({ leagueId: "L" });

    expect(view.matchdays.map((m) => m.state)).toEqual([
      "played",
      "upcoming",
      "upcoming",
      "upcoming",
      "upcoming",
      "upcoming",
      "bonus",
    ]);
  });

  it("tells the return leg from the first one", async () => {
    const view = await getManagerMatchday(world()).execute({ leagueId: "L", round: 4 });
    expect(view.leg).toBe("return");
  });

  it("shows neither first nor return leg in a single round (#2100)", async () => {
    const view = await getManagerMatchday(world({ legs: 1 })).execute({ leagueId: "L", round: 1 });
    expect(view.leg).toBeNull();
  });

  it("shows a bonus matchday without any head-to-head", async () => {
    const view = await getManagerMatchday(world()).execute({ leagueId: "L", round: 7 });

    expect(view).toMatchObject({ state: "bonus", leg: null, duels: [] });
  });

  it("refuses a matchday the schedule does not have", async () => {
    await expect(getManagerMatchday(world()).execute({ leagueId: "L", round: 9 })).rejects.toEqual(
      new UseCaseError("MATCHDAY_NOT_FOUND"),
    );
  });

  it("says the championship has not started before the schedule is drawn", async () => {
    await expect(
      getManagerMatchday(world({ started: false })).execute({ leagueId: "L" }),
    ).rejects.toEqual(new UseCaseError("MANAGER_SEASON_NOT_STARTED"));
  });

  it("refuses a league the player is not in", async () => {
    await expect(getManagerMatchday(world()).execute({ leagueId: "X" })).rejects.toEqual(
      new UseCaseError("LEAGUE_NOT_FOUND"),
    );
  });
});

describe("getManagerStandings", () => {
  it("ranks on points, wins, difference, then points scored, bonus matchday aside", async () => {
    // Given matchday 1 is scored and max scored 5000 on the bonus matchday
    // When zoe opens the standings
    const view = await getManagerStandings(world()).execute({ leagueId: "L" });

    // Then zoe leads with 3 points, the draw gives 1 each, max has 0
    expect(
      view.rows.map((r) => [
        r.participant.pseudo,
        r.rank,
        r.wins,
        r.draws,
        r.losses,
        r.difference,
        r.points,
        r.mine,
      ]),
    ).toEqual([
      ["Joueur zoe", 1, 1, 0, 0, 200, 3, true],
      ["Joueur ali", 2, 0, 1, 0, 0, 1, false],
      ["Joueur bea", 2, 0, 1, 0, 0, 1, false],
      ["Joueur max", 4, 0, 0, 1, -200, 0, false],
    ]);
  });

  it("gives the player's next head-to-head, at home or away", async () => {
    const view = await getManagerStandings(world()).execute({ leagueId: "L" });

    expect(view.next).toMatchObject({
      round: 2,
      competitionName: "Meeting 2",
      opponent: { userId: "bea" },
      home: false,
    });
  });

  it("reads the standings of a finished season in its honours (#3012)", async () => {
    // Given a season over whose honours crown max, while the scores still stored would crown zoe:
    // a competition was deleted since, or the scores computed again with other rules
    const duels = [{ round: 1, home: "zoe", away: "max", homeScore: 600, awayScore: 700 }];
    const honours = {
      leagueId: "L",
      leagueName: "Ligue des copains",
      endedAt: "2026-11-13T10:00:00.000Z",
      championId: "max",
      standings: managerStandings(["zoe", "max"], duels),
      duels,
      players: [],
      titleChange: null,
    };
    const ports = world({ honours });

    // When zoe opens the standings
    const view = await getManagerStandings(ports).execute({ leagueId: "L" });

    // Then they are those of the honours, with nothing left to play
    expect(view.ended).toBe(true);
    expect(view.rows.map((r) => [r.userId, r.rank, r.points])).toEqual([
      ["max", 1, 3],
      ["zoe", 2, 0],
    ]);
    expect(view.next).toBeNull();
    // And the matchday shows the head-to-head they count
    const day = await getManagerMatchday(ports).execute({ leagueId: "L", round: 1 });
    expect(day.duels.find((d) => d.mine)).toMatchObject({ homeScore: 600, awayScore: 700 });
  });

  it("says the season is over only once the bonus matchday is scored too", async () => {
    // Given every head-to-head matchday is scored, the bonus one not yet
    const duelDays = [1, 2, 3, 4, 5, 6].flatMap((r) =>
      ["zoe", "max", "ali", "bea"].map((userId) => ({
        competitionId: `c${r}`,
        userId,
        total: 100,
      })),
    );
    const standings = getManagerStandings(world({ scores: duelDays }));

    // When zoe opens the standings, then the season still plays
    expect((await standings.execute({ leagueId: "L" })).ended).toBe(false);

    // Given the bonus matchday is scored, then the season is over
    const all = [...duelDays, { competitionId: "c7", userId: "zoe", total: 50 }];
    expect(
      (await getManagerStandings(world({ scores: all })).execute({ leagueId: "L" })).ended,
    ).toBe(true);
  });

  it("lists every participant at zero before the season starts", async () => {
    const view = await getManagerStandings(world({ started: false })).execute({ leagueId: "L" });

    expect(view.started).toBe(false);
    expect(view.ended).toBe(false);
    expect(view.next).toBeNull();
    expect(view.rows.map((r) => [r.rank, r.points])).toEqual([
      [1, 0],
      [1, 0],
      [1, 0],
      [1, 0],
    ]);
  });
});

describe("the head-to-heads against a player who left (#2954)", () => {
  it("keeps what they played in the matchday and the standings, without a pseudo", async () => {
    // Given max, beaten 900 – 700 by zoe on matchday 1, left the league since
    const ports = world({ gone: "max" });

    // When zoe opens the matchday and the standings
    const matchday = await getManagerMatchday(ports).execute({ leagueId: "L", round: 1 });
    const standings = await getManagerStandings(ports).execute({ leagueId: "L" });

    // Then her win and her 3 points are still there, and max still has his line, with no pseudo
    expect(matchday.duels[0]).toMatchObject({
      home: { userId: "zoe" },
      away: { pseudo: null },
      homeScore: 900,
      awayScore: 700,
      result: "home",
    });
    expect(
      standings.rows.map((r) => [r.participant.pseudo, r.rank, r.difference, r.points]),
    ).toEqual([
      ["Joueur zoe", 1, 200, 3],
      ["Joueur ali", 2, 0, 1],
      ["Joueur bea", 2, 0, 1],
      [null, 4, -200, 0],
    ]);
  });

  it("wins a head-to-head with one point against the empty place", async () => {
    // Given bea left before matchday 2, where zoe scored 1 point
    const scores = [{ competitionId: "c2", userId: "zoe", total: 1 }];

    // When zoe opens matchday 2
    const view = await getManagerMatchday(world({ gone: "bea", scores })).execute({
      leagueId: "L",
      round: 2,
    });

    // Then she won 1 – 0
    expect(view.duels[0]).toMatchObject({ homeScore: 0, awayScore: 1, result: "away" });
  });
});

describe("getFirstLegResult", () => {
  // Matchday 4 is the return of matchday 1: max hosts zoe.
  function returnWorld(userId = "zoe") {
    const w = world();
    const season: ManagerSeasonRepository = {
      season: async () => {
        const data = await w.season.season("L");
        return { ...data, fixtures: [...data.fixtures, { round: 4, home: "max", away: "zoe" }] };
      },
    };
    return { ...w, season, userId };
  }

  it("shows the first leg result against the opponent of the return leg", async () => {
    const result = await getFirstLegResult(returnWorld()).execute({
      leagueId: "L",
      competitionId: "c4",
    });
    expect(result).toMatchObject({
      opponent: "max",
      opponentPseudo: "Joueur max",
      myScore: 900,
      theirScore: 700,
      outcome: "win",
    });
  });

  it("shows nothing on the first leg", async () => {
    const result = await getFirstLegResult(returnWorld()).execute({
      leagueId: "L",
      competitionId: "c1",
    });
    expect(result).toBeNull();
  });

  it("refuses a player who is not in the league", async () => {
    const w = returnWorld();
    const ports = { ...w, managerLeagues: { find: async () => null } };
    await expect(
      getFirstLegResult(ports).execute({ leagueId: "L", competitionId: "c4" }),
    ).rejects.toMatchObject({ code: "LEAGUE_NOT_FOUND" });
  });
});
