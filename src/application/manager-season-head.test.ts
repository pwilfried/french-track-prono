import { describe, expect, it } from "vitest";

import type { EventSummary, ResultLine } from "@/domain/event";
import type { CatalogueAthlete } from "@/domain/manager-catalogue";
import { managerStandings } from "@/domain/manager-championship";
import { AFTER_MATCHDAY_HOURS } from "@/domain/manager-stage";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { UseCaseError } from "./errors";

import type { MyManagerBids } from "./manager-bids";
import type { ManagerSeasonData } from "./manager-championship";
import type { DuelScore } from "./manager-duel";
import type { ManagerLeagueFile } from "./manager-leagues";
import type { LineupCompetition, SavedSheet } from "./manager-lineup";
import { getSeasonHead } from "./manager-season-head";

const NOW = "2026-11-13T12:00:00.000Z";
const HOUR = 3600 * 1000;
const inHours = (n: number) => new Date(Date.parse(NOW) + n * HOUR).toISOString();

const participant = (userId: string, number: number) => ({
  userId,
  pseudo: `Joueur ${userId}`,
  outfit: { ...DEFAULT_OUTFIT, number, color: "blue" as const },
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
  races: 0,
  scheduled: 0,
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
    duelScores?: DuelScore[] | Record<string, DuelScore[]>;
    sheet?: SavedSheet;
    events?: EventSummary[];
    results?: Record<string, ResultLine[]>;
    /** The participant who left the league. */
    gone?: string;
    honours?: ManagerSeasonData["honours"];
  } = {},
) {
  const league = {
    id: "L",
    name: "Ligue des copains",
    rules: { lineup: { max: 8, perFamily: 2, bench: 4 } },
    participants: [
      participant("zoe", 7),
      participant("max", 12),
      participant("ana", 3),
      participant("leo", 9),
    ].filter((p) => p.userId !== options.gone),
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
    ...(options.honours ? { honours: options.honours } : {}),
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
    { ...athlete("j1", "horizontal_jumps"), discipline: "Longueur" },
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
      sheet: async () => options.sheet ?? { disciplines: {}, sheet: null },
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
    duels: {
      scores: async (_league: string, competitionId: string) => {
        const scores = options.duelScores ?? [];
        return Array.isArray(scores) ? scores : (scores[competitionId] ?? []);
      },
    },
    events: {
      listByCompetition: async (slug: string) =>
        slug === "meeting-1" ? (options.events ?? []) : [],
      findBySlug: async (_competition: string | null, slug: string) => {
        const event = options.events?.find((e) => e.slug === slug);
        return event
          ? {
              ...event,
              entries: [],
              results: options.results?.[slug] ?? [],
              subDisciplines: [],
              previousRounds: [],
            }
          : null;
      },
    },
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

  it("keeps the place of a player who left in the standings (#2954)", async () => {
    // Given ana won matchday 1 with more points than zoe, then left
    const head = await getSeasonHead(
      world({ gone: "ana", scores: matchday1(500, 400, 900, 100) }),
    ).execute({ leagueId: "L", now: NOW });

    // Then zoe is still second behind her place, without a pseudo
    expect(head.standings?.rows.slice(0, 2).map((r) => [r.participant.pseudo, r.rank])).toEqual([
      [null, 1],
      ["Joueur zoe", 2],
    ]);
  });

  it("has no standings before a head-to-head is computed", async () => {
    const head = await getSeasonHead(world()).execute({ leagueId: "L", now: NOW });
    expect(head.standings).toBeNull();
    expect(head.previous).toBeNull();
  });

  it("follows the live matchday: the score, the events with a result, each starter's points", async () => {
    // Given matchday 1 locked 6 hours ago; s2 came in for s1 and ran 11.40, 3rd, for 24 points;
    // j1 jumps tonight; the 100 m has its result, the long jump and the men's 200 m not yet
    const event = (slug: string, discipline: string, gender: "F" | "M", status: string) =>
      ({
        id: slug,
        slug,
        discipline,
        gender,
        startsAt: inHours(slug === "longueur-f" ? 3 : -2),
        lockAt: inHours(-6),
        isFeatured: false,
        status,
        round: "final",
      }) as EventSummary;
    const head = await getSeasonHead(
      world({
        lineups: [
          competition(1, -6, { lineup: ["s1", "j1"] }),
          competition(2, 240),
          competition(3, 400),
          competition(4, 600),
        ],
        sheet: {
          disciplines: {},
          sheet: {
            starters: [
              { athleteId: "s1", discipline: "100 m" },
              { athleteId: "j1", discipline: "Longueur" },
            ],
            bench: [{ athleteId: "s2" }],
          },
        } as SavedSheet,
        duelScores: [
          {
            userId: "zoe",
            total: 24,
            athletes: [
              {
                athleteId: "s2",
                discipline: "100 m",
                mark: "11.40",
                status: "ok",
                total: 24,
                substitution: { starterId: "s1", reason: "absent" },
              },
              { athleteId: "j1", discipline: "Longueur", mark: null, status: null, total: 0 },
            ] as DuelScore["athletes"],
          },
          { userId: "max", total: 30, athletes: [] },
        ],
        events: [
          event("100-m-f", "100 m", "F", "finished"),
          event("longueur-f", "Longueur", "F", "upcoming"),
          event("200-m-h", "200 m", "M", "live"),
        ],
        results: {
          "100-m-f": [
            { athleteId: "x", slug: "x", name: "X", countryCode: "FR", rank: 1, mark: "11.10" },
            { athleteId: "s2", slug: "s2", name: "S2", countryCode: "FR", rank: 3, mark: "11.40" },
          ],
        },
      }),
    ).execute({ leagueId: "L", now: NOW });

    // Then zoe follows the live matchday: 24 to 30 against max, 1 event of 3 with its result
    expect(head.stage).toBe("live");
    expect(head.live).toEqual({
      round: 1,
      bonus: false,
      competitionName: "Meeting 1",
      slug: "meeting-1",
      opponent: expect.objectContaining({ userId: "max" }),
      homeId: "zoe",
      myScore: 24,
      theirScore: 30,
      events: { done: 1, total: 3 },
      updatedAt: NOW,
      athletes: [
        {
          name: "Athlète s2",
          discipline: "100 m",
          result: { mark: "11.40", status: "ok", place: 3, points: 24 },
          startsAt: inHours(-2),
          replaces: "Athlète s1",
        },
        {
          name: "Athlète j1",
          discipline: "Longueur",
          result: null,
          startsAt: inHours(3),
          replaces: null,
        },
      ],
    });
  });

  it("leads to the bonus matchday, without opponent, with those entered family by family", async () => {
    // Given matchdays 1 to 3 are computed and the bonus matchday 4 locks tomorrow
    const scored = (c: string) =>
      ["zoe", "max", "ana", "leo"].map((userId) => ({
        competitionId: c,
        userId,
        total: 500,
      }));
    const head = await getSeasonHead(
      world({
        scores: [...scored("c1"), ...scored("c2"), ...scored("c3")],
        lineups: [
          competition(1, -400),
          competition(2, -200),
          competition(3, -100),
          competition(4, 24, { entered: ["t1"] }),
        ],
      }),
    ).execute({ leagueId: "L", now: NOW });

    expect(head.stage).toBe("bonus");
    expect(head.next).toMatchObject({ round: 4, bonus: true, opponent: null });
    expect(head.team).toMatchObject({
      competitionName: "Meeting 4",
      families: expect.arrayContaining([{ family: "throws", athletes: 1, entered: 1 }]),
    });
  });

  it("crowns the champion at the end of the season and tells the player's season", async () => {
    // Given every matchday is computed: zoe beat max 900-500 and ana 700-400, lost to leo
    const line = (c: string, userId: string, total: number) => ({
      competitionId: c,
      userId,
      total,
    });
    const athletes = (...a: [string, number][]) =>
      a.map(([athleteId, total]) => ({ athleteId, total })) as DuelScore["athletes"];
    const head = await getSeasonHead(
      world({
        scores: [
          ...matchday1(900, 500, 600, 300),
          line("c2", "ana", 400),
          line("c2", "zoe", 700),
          line("c2", "max", 500),
          line("c2", "leo", 450),
          line("c3", "zoe", 300),
          line("c3", "leo", 800),
          line("c3", "max", 600),
          line("c3", "ana", 500),
          line("c4", "zoe", 200),
        ],
        lineups: [
          competition(1, -600),
          competition(2, -400),
          competition(3, -200),
          competition(4, -100),
        ],
        duelScores: {
          c1: [{ userId: "zoe", total: 900, athletes: athletes(["s1", 600], ["j1", 300]) }],
          c2: [{ userId: "zoe", total: 700, athletes: athletes(["s1", 500], ["s2", 200]) }],
          c3: [{ userId: "zoe", total: 300, athletes: athletes(["j1", 300]) }],
          c4: [{ userId: "zoe", total: 200, athletes: athletes(["j1", 200]) }],
        },
      }),
    ).execute({ leagueId: "L", now: NOW });

    // Then zoe is champion ahead of max on the difference, 2-0-1 for 6 points
    expect(head.stage).toBe("over");
    const end = head.end!;
    expect(end).toMatchObject({
      champion: expect.objectContaining({ userId: "zoe" }),
      rank: 1,
      players: 4,
      wins: 2,
      draws: 0,
      losses: 1,
      points: 6,
      // Bonus matchday included
      managerPoints: 2100,
      biggestWin: {
        round: 1,
        opponent: expect.objectContaining({ userId: "max" }),
        myScore: 900,
        theirScore: 500,
      },
      bestAthlete: { name: "Athlète s1", points: 1100 },
      // j1: 800 points for 20 credits, better value than s1's 1,100 for 30
      bestBuy: { name: "Athlète j1", paid: 20, points: 800 },
    });
    expect(end.rows.map((r) => [r.participant.userId, r.mine, r.champion])).toEqual([
      ["zoe", true, true],
      ["max", false, false],
      ["leo", false, false],
      ["ana", false, false],
    ]);
    expect(head.next).toBeNull();
  });

  it("tells the end of the season of the honours, and that a corrected result moved the title (#3012)", async () => {
    // Given a season whose corrected honours crown max, one result of its last matchday missing again
    const duels = [{ round: 1, home: "zoe", away: "max", homeScore: 600, awayScore: 700 }];
    const head = await getSeasonHead(
      world({
        scores: matchday1(900, 500, 600, 300),
        honours: {
          leagueId: "L",
          leagueName: "Ligue des copains",
          endedAt: NOW,
          championId: "max",
          standings: managerStandings(["zoe", "max"], duels),
          duels,
          players: [
            { userId: "zoe", managerPoints: 640, bestAthlete: { name: "Athlète A", points: 400 } },
          ],
          titleChange: { formerId: "zoe" },
        },
      }),
    ).execute({ leagueId: "L", now: NOW });

    // Then zoe reads the same season as on « Fin de saison », and why she lost the title
    expect(head.stage).toBe("over");
    expect(head.next).toBeNull();
    expect(head.end).toMatchObject({
      champion: { userId: "max" },
      titleChange: { mine: "lost", former: { userId: "zoe" } },
      rank: 2,
      players: 2,
      losses: 1,
      points: 0,
      managerPoints: 640,
      bestAthlete: { name: "Athlète A", points: 400 },
    });
  });

  // Break check v0.52 (#1782): the head of the season reads nothing of a league the player is
  // not in, whether the league is unknown or the player is no member of it.
  it("answers LEAGUE_NOT_FOUND for a league the player is not in", async () => {
    await expect(
      getSeasonHead(world()).execute({ leagueId: "someone-else", now: NOW }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));

    const outsider = world();
    outsider.lineups.mine = async () => "not_member" as never;
    await expect(getSeasonHead(outsider).execute({ leagueId: "L", now: NOW })).rejects.toEqual(
      new UseCaseError("LEAGUE_NOT_FOUND"),
    );
  });
});
