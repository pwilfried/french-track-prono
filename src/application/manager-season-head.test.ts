import { describe, expect, it } from "vitest";

import type { CatalogueAthlete } from "@/domain/manager-catalogue";
import { AFTER_MATCHDAY_HOURS } from "@/domain/manager-stage";

import type { MyManagerBids } from "./manager-bids";
import type { ManagerSeasonData } from "./manager-championship";
import type { DuelScore } from "./manager-duel";
import type { ManagerLeagueFile } from "./manager-leagues";
import type { LineupCompetition } from "./manager-lineup";
import { getSeasonHead } from "./manager-season-head";

const NOW = "2026-11-13T12:00:00.000Z";
const HOUR = 3600 * 1000;
const inHours = (n: number) => new Date(Date.parse(NOW) + n * HOUR).toISOString();

const participant = (userId: string, number: number) => ({
  userId,
  pseudo: `Joueur ${userId}`,
  bib: { number, color: "blue" as const },
});

const competition = (
  n: number,
  lockInHours: number,
  more: Partial<LineupCompetition> = {},
): LineupCompetition => ({
  competitionId: `c${n}`,
  slug: `meeting-${n}`,
  name: `Meeting ${n}`,
  startsOn: inHours(lockInHours).slice(0, 10),
  lockAt: inHours(lockInHours),
  entered: [],
  lineup: null,
  ...more,
});

const athlete = (id: string, family: CatalogueAthlete["family"]): CatalogueAthlete => ({
  athleteId: id,
  slug: id,
  name: `Athlète ${id}`,
  countryCode: "FR",
  sex: "F",
  discipline: "100 m",
  family,
  pb: null,
  sb: null,
  price: 5,
  available: false,
});

/**
 * Zoe (signed in), max, ana and leo; the mercato is closed. Matchdays 1 to 3 are head-to-heads on
 * c1 to c3, matchday 4 a bonus one on c4. Zoe meets max on matchday 1 at home, ana away on 2.
 */
function world(
  options: {
    started?: boolean;
    scores?: ManagerSeasonData["scores"];
    lineups?: LineupCompetition[];
    duelScores?: DuelScore[];
  } = {},
) {
  const league = {
    id: "L",
    name: "Ligue des copains",
    participants: [
      participant("zoe", 7),
      participant("max", 12),
      participant("ana", 3),
      participant("leo", 9),
    ],
  } as ManagerLeagueFile;
  const data: ManagerSeasonData = {
    matchdays: [
      { round: 1, competitionId: "c1", competitionName: "Meeting 1", bonus: false },
      { round: 2, competitionId: "c2", competitionName: "Meeting 2", bonus: false },
      { round: 3, competitionId: "c3", competitionName: "Meeting 3", bonus: false },
      { round: 4, competitionId: "c4", competitionName: "Meeting 4", bonus: true },
    ],
    fixtures: [
      { round: 1, home: "zoe", away: "max" },
      { round: 1, home: "ana", away: "leo" },
      { round: 2, home: "ana", away: "zoe" },
      { round: 2, home: "max", away: "leo" },
      { round: 3, home: "zoe", away: "leo" },
      { round: 3, home: "max", away: "ana" },
    ],
    scores: options.scores ?? [],
  };
  const bids: MyManagerBids = {
    budget: 100,
    mercatoOpen: false,
    mercatoClosed: true,
    mercatoDone: false,
    roundEndsAt: null,
    round: null,
    team: [
      { athleteId: "s1", amount: 30, round: 1 },
      { athleteId: "s2", amount: 12, round: 2 },
      { athleteId: "j1", amount: 20, round: 1 },
      { athleteId: "t1", amount: 8, round: 3 },
    ],
    bids: [],
  };
  const catalogue = [
    athlete("s1", "sprint"),
    athlete("s2", "hurdles"),
    athlete("j1", "horizontal_jumps"),
    athlete("t1", "throws"),
  ];
  return {
    userId: "zoe",
    managerLeagues: { find: async (id: string) => (id === "L" ? league : null) },
    season: {
      season: async () =>
        options.started === false ? { matchdays: [], fixtures: [], scores: [] } : data,
    },
    lineups: {
      mine: async () =>
        options.lineups ?? [
          competition(1, 72, { entered: ["s1", "s2", "j1"] }),
          competition(2, 240),
          competition(3, 400),
          competition(4, 600),
        ],
    },
    bids: { mine: async () => bids },
    catalogue: { list: async () => catalogue },
    duels: { scores: async () => options.duelScores ?? [] },
  };
}

const matchday1 = (zoe: number, max: number, ana = 500, leo = 400) => [
  { competitionId: "c1", userId: "zoe", total: zoe },
  { competitionId: "c1", userId: "max", total: max },
  { competitionId: "c1", userId: "ana", total: ana },
  { competitionId: "c1", userId: "leo", total: leo },
];

describe("the head of the season tab of a Manager league", () => {
  it("is the mercato before the schedule is drawn", async () => {
    // Given the mercato of « Ligue des copains » is not closed yet
    const head = await getSeasonHead(world({ started: false })).execute({
      leagueId: "L",
      now: NOW,
    });

    // Then the page keeps its mercato head
    expect(head.stage).toBe("mercato");
    expect(head.next).toBeNull();
  });

  it("leads to the lineup of matchday 1 once the mercato is closed", async () => {
    // Given the mercato is closed and matchday 1 locks in 3 days
    // When zoe opens the league
    const head = await getSeasonHead(world()).execute({ leagueId: "L", now: NOW });

    // Then she sees matchday 1, its lock, her opponent at home, and her lineup to do
    expect(head.stage).toBe("before_first");
    expect(head.next).toMatchObject({
      round: 1,
      bonus: false,
      competitionName: "Meeting 1",
      slug: "meeting-1",
      lockAt: inHours(72),
      opponent: { userId: "max" },
      home: true,
      lineup: { state: "todo" },
    });
  });

  it("tells the team in brief before matchday 1, with a family nobody is entered in", async () => {
    const head = await getSeasonHead(world()).execute({ leagueId: "L", now: NOW });

    // Then 4 athletes: both sprinters and the jumper entered in Meeting 1, not the thrower
    expect(head.team).toEqual({
      size: 4,
      competitionName: "Meeting 1",
      families: [
        { family: "sprint", athletes: 2, entered: 2 },
        { family: "distance", athletes: 0, entered: 0 },
        { family: "jumps", athletes: 1, entered: 1 },
        { family: "throws", athletes: 1, entered: 0 },
      ],
    });
  });

  it("sums the mercato up before matchday 1: the biggest buy and the budget spent", async () => {
    const head = await getSeasonHead(world()).execute({ leagueId: "L", now: NOW });

    expect(head.mercato).toEqual({
      biggest: { name: "Athlète s1", paid: 30 },
      spent: 70,
      budget: 100,
    });
  });

  it("draws the calendar: competition, date, opponent, venue, bonus matchday marked", async () => {
    const head = await getSeasonHead(world()).execute({ leagueId: "L", now: NOW });

    expect(
      head.calendar.map((d) => [d.round, d.competitionName, d.opponent?.userId, d.home, d.state]),
    ).toEqual([
      [1, "Meeting 1", "max", true, "next"],
      [2, "Meeting 2", "ana", false, "upcoming"],
      [3, "Meeting 3", "leo", true, "upcoming"],
      [4, "Meeting 4", undefined, null, "upcoming"],
    ]);
    expect(head.calendar[3]!.bonus).toBe(true);
    expect(head.calendar[0]!.startsOn).toBe(inHours(72).slice(0, 10));
  });

  it("tells after a matchday the verdict, the points won, the new place, the top and the flop", async () => {
    // Given zoe routed max 900 to 500 on matchday 1, and matchday 2 locks in 10 days
    const head = await getSeasonHead(
      world({
        scores: matchday1(900, 500),
        lineups: [
          competition(1, -48, { lineup: ["s1", "j1"] }),
          competition(2, 240),
          competition(3, 400),
          competition(4, 600),
        ],
        duelScores: [
          {
            userId: "zoe",
            total: 900,
            athletes: [
              { athleteId: "s1", total: 600 } as DuelScore["athletes"][number],
              { athleteId: "j1", total: 300 } as DuelScore["athletes"][number],
            ],
          },
        ],
      }),
    ).execute({ leagueId: "L", now: NOW });

    // Then she reads a rout, +3, first place up from a shared first, her best and worst athletes
    expect(head.stage).toBe("after_matchday");
    expect(head.after).toEqual({
      round: 1,
      homeId: "zoe",
      opponent: expect.objectContaining({ userId: "max" }),
      myScore: 900,
      theirScore: 500,
      outcome: "win",
      rout: true,
      points: 3,
      rank: 1,
      move: 0,
      top: { name: "Athlète s1", points: 600 },
      flop: { name: "Athlète j1", points: 300 },
    });
    // And the next matchday comes after it, the lineup of matchday 1 carried over by default
    expect(head.next).toMatchObject({ round: 2, lineup: { state: "carried", fromRound: 1 } });
    expect(head.team).toBeNull();
  });

  it("puts the next matchday first once its lock is close, with the last result under it", async () => {
    // Given zoe lost to max on matchday 1 and validated her lineup for matchday 2, locking soon
    const head = await getSeasonHead(
      world({
        scores: matchday1(400, 500),
        lineups: [
          competition(1, -48),
          competition(2, AFTER_MATCHDAY_HOURS - 1, { lineup: ["s1"] }),
          competition(3, 400),
          competition(4, 600),
        ],
      }),
    ).execute({ leagueId: "L", now: NOW });

    expect(head.stage).toBe("before_matchday");
    expect(head.after).toBeNull();
    expect(head.next).toMatchObject({ round: 2, opponent: { userId: "ana" }, home: false });
    expect(head.next!.lineup).toEqual({ state: "validated" });
    expect(head.previous).toEqual({
      round: 1,
      homeId: "zoe",
      opponent: expect.objectContaining({ userId: "max" }),
      myScore: 400,
      theirScore: 500,
      outcome: "loss",
    });
  });

  it("shows the mini standings with the gap to the player just ahead", async () => {
    // Given after matchday 1, ana and max won, zoe lost
    const head = await getSeasonHead(world({ scores: matchday1(400, 500, 600, 300) })).execute({
      leagueId: "L",
      now: NOW,
    });

    // Then the top 3, zoe 3rd among them, 3 points behind max
    expect(head.standings!.rows.map((r) => [r.participant.userId, r.rank, r.mine])).toEqual([
      ["ana", 1, false],
      ["max", 2, false],
      ["zoe", 3, true],
    ]);
    expect(head.standings!.gap).toEqual({
      kind: "behind",
      other: expect.objectContaining({ userId: "max" }),
      points: 3,
    });
  });

  it("has no standings before a head-to-head is computed", async () => {
    const head = await getSeasonHead(world()).execute({ leagueId: "L", now: NOW });
    expect(head.standings).toBeNull();
    expect(head.previous).toBeNull();
  });
});
