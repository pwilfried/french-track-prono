import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { DisciplineFamily } from "./discipline";
import {
  championshipTrophies,
  competitionOver,
  exclusionPodium,
  freshTrophies,
  generalMetal,
  generalTrophies,
  leagueOver,
  leagueSeason,
  leagueTrophies,
  managerTrophies,
  mostPlayedAnimal,
  podiumMetal,
  trophyKey,
  trophyMoments,
  trophyShelves,
  witnessTrophies,
  type FinishedLeague,
  type Trophy,
  type TrophyLine,
} from "./trophies";
import { DEFAULT_CUTOVER } from "./season";

// 18:00 UTC: 19:00 or 20:00 in Paris, the evening of that day.
const line = (
  userId: string,
  points: number,
  day = "2026-07-10",
  competitionSlug = "meeting-a",
  eventFamily: DisciplineFamily = "sprint",
): TrophyLine => ({
  userId,
  points,
  reasons: [],
  eventStartsAt: `${day}T18:00:00.000Z`,
  eventFamily,
  competitionSlug,
});

const league = (lines: TrophyLine[], over: Partial<FinishedLeague> = {}): FinishedLeague => ({
  id: "L",
  name: "Les copains",
  season: 2026,
  memberIds: ["ana", "bob", "cyd", "dan"],
  lines,
  competitions: [{ slug: "meeting-a", endsOn: "2026-07-12" }],
  ...over,
});

const of = (trophies: Trophy[], kind: Trophy["kind"]) =>
  trophies
    .filter((t) => t.kind === kind)
    .map((t) => (t.metal ? `${t.userId}:${t.metal}` : t.userId))
    .sort();

describe("metals", () => {
  it("gives gold, silver and bronze to the podium of a league only", () => {
    expect([1, 2, 3, 4].map(podiumMetal)).toEqual(["gold", "silver", "bronze", null]);
  });

  it("gives the laurel in gold to the 1st, silver to the 2nd and 3rd, bronze down to the 10th", () => {
    expect([1, 2, 3, 4, 10, 11].map(generalMetal)).toEqual([
      "gold",
      "silver",
      "silver",
      "bronze",
      "bronze",
      null,
    ]);
  });
});

describe("animals", () => {
  it("picks the animal of the family most played, adding up the two families of the hare", () => {
    const lines = [
      line("ana", 1, undefined, undefined, "sprint"),
      line("ana", 1, undefined, undefined, "sprint"),
      line("bob", 1, undefined, undefined, "middle"),
      line("bob", 1, undefined, undefined, "long"),
      line("cyd", 1, undefined, undefined, "long"),
    ];
    expect(mostPlayedAnimal(lines)).toBe("lievre");
  });

  it("breaks a tie by the order of the animals and falls back on the hare without lines", () => {
    expect(
      mostPlayedAnimal([
        line("a", 1, undefined, undefined, "throws"),
        line("a", 1, undefined, undefined, "hurdles"),
      ]),
    ).toBe("impala");
    expect(mostPlayedAnimal([])).toBe("lievre");
  });
});

describe("when a trophy is final", () => {
  it("ends a competition the day after its last day", () => {
    const c = { slug: "c", endsOn: "2026-07-12" };
    expect(competitionOver(c, "2026-07-12")).toBe(false);
    expect(competitionOver(c, "2026-07-13")).toBe(true);
  });

  it("ends a league once each of its competitions is over, in the season of the last one", () => {
    const competitions = [
      { slug: "a", endsOn: "2026-07-12" },
      { slug: "b", endsOn: "2027-01-05" },
    ];
    expect(leagueOver(competitions, "2026-12-01")).toBe(false);
    expect(leagueOver(competitions, "2027-01-06")).toBe(true);
    expect(leagueOver([], "2027-01-06")).toBe(false);
    expect(leagueSeason(competitions, DEFAULT_CUTOVER)).toBe(2027);
    expect(leagueSeason([{ slug: "a", endsOn: "2026-09-30" }], DEFAULT_CUTOVER)).toBe(2026);
  });
});

describe("leagueTrophies — podium", () => {
  it("gives the top 3 of a league of 4 players the statuette of its most played family", () => {
    const trophies = leagueTrophies(
      league([line("ana", 30), line("bob", 20), line("cyd", 10), line("dan", 5)]),
    );
    expect(of(trophies, "league")).toEqual(["ana:gold", "bob:silver", "cyd:bronze"]);
    expect(trophies.find((t) => t.kind === "league")).toMatchObject({
      season: 2026,
      leagueId: "L",
      leagueName: "Les copains",
      animal: "guepard",
    });
  });

  it("gives no podium in a league of fewer than 4 players", () => {
    const trophies = leagueTrophies(
      league([line("ana", 30), line("bob", 20), line("cyd", 10)], {
        memberIds: ["ana", "bob", "cyd"],
      }),
    );
    expect(of(trophies, "league")).toEqual([]);
  });

  it("counts a member without any point among the 4 players, but gives them nothing", () => {
    const trophies = leagueTrophies(league([line("ana", 30), line("bob", 20), line("cyd", 10)]));
    expect(of(trophies, "league")).toEqual(["ana:gold", "bob:silver", "cyd:bronze"]);
    const noPoints = leagueTrophies(league([line("ana", 30), line("bob", 20)]));
    expect(of(noPoints, "league")).toEqual(["ana:gold", "bob:silver"]);
  });

  it("shares the metal between players still tied and skips the rank after them", () => {
    const trophies = leagueTrophies(
      league([line("ana", 30), line("bob", 20), line("cyd", 20), line("dan", 10)]),
    );
    expect(of(trophies, "league")).toEqual(["ana:gold", "bob:silver", "cyd:silver"]);
  });

  it("breaks a tie on points with the perfect podiums, as the league ranking does", () => {
    const perfect = { ...line("cyd", 20), reasons: [{ kind: "perfect_podium" as const }] };
    const trophies = leagueTrophies(
      league([line("ana", 30), line("bob", 20), perfect, line("dan", 10)]),
    );
    expect(of(trophies, "league")).toEqual(["ana:gold", "bob:bronze", "cyd:silver"]);
  });
});

describe("leagueTrophies — Chrono figé", () => {
  it("goes to the most points won in one competition day of the league", () => {
    const trophies = leagueTrophies(
      league([
        line("ana", 10, "2026-07-10"),
        line("ana", 10, "2026-07-11"),
        line("bob", 15, "2026-07-11"),
        line("cyd", 4, "2026-07-10"),
      ]),
    );
    expect(of(trophies, "chrono")).toEqual(["bob"]);
    expect(trophies.find((t) => t.kind === "chrono")?.points).toBe(15);
  });

  it("goes to every player tied on the best day, never with 0 points", () => {
    const tied = leagueTrophies(league([line("ana", 12), line("bob", 12), line("cyd", 3)]));
    expect(of(tied, "chrono")).toEqual(["ana", "bob"]);
    expect(of(leagueTrophies(league([line("ana", 0)])), "chrono")).toEqual([]);
  });

  it("adds up the events of one day only, Paris time", () => {
    const late = { ...line("ana", 6), eventStartsAt: "2026-07-10T21:30:00.000Z" };
    const trophies = leagueTrophies(league([line("ana", 6), late, line("bob", 10)]));
    expect(of(trophies, "chrono")).toEqual(["ana"]);
  });
});

describe("leagueTrophies — Record de ligue", () => {
  const competitions = [
    { slug: "meeting-a", endsOn: "2026-06-01" },
    { slug: "meeting-b", endsOn: "2026-07-01" },
    { slug: "meeting-c", endsOn: "2026-08-01" },
  ];

  it("goes to the player who beats the best total of an earlier competition", () => {
    const trophies = leagueTrophies(
      league(
        [
          line("ana", 20, "2026-06-01", "meeting-a"),
          line("bob", 25, "2026-07-01", "meeting-b"),
          line("cyd", 22, "2026-08-01", "meeting-c"),
        ],
        { competitions },
      ),
    );
    expect(of(trophies, "record")).toEqual(["bob"]);
  });

  it("is not won by equalling the record, nor in the first competition", () => {
    const trophies = leagueTrophies(
      league(
        [line("ana", 20, "2026-06-01", "meeting-a"), line("bob", 20, "2026-07-01", "meeting-b")],
        { competitions },
      ),
    );
    expect(of(trophies, "record")).toEqual([]);
  });

  it("can be won by several players, once each per league", () => {
    const trophies = leagueTrophies(
      league(
        [
          line("ana", 10, "2026-06-01", "meeting-a"),
          line("bob", 15, "2026-07-01", "meeting-b"),
          line("cyd", 15, "2026-07-01", "meeting-b"),
          line("bob", 30, "2026-08-01", "meeting-c"),
        ],
        { competitions },
      ),
    );
    expect(of(trophies, "record")).toEqual(["bob", "cyd"]);
    expect(trophies.filter((t) => t.kind === "record").map((t) => t.points)).toEqual([30, 15]);
  });
});

describe("managerTrophies", () => {
  it("gives the top 3 of the Manager standings the hare, shared on a full tie", () => {
    const trophies = managerTrophies(
      {
        leagueId: "M",
        leagueName: "Mercato",
        endedAt: "2026-09-14T08:00:00.000Z",
        standings: [
          { userId: "ana", rank: 1 },
          { userId: "bob", rank: 1 },
          { userId: "cyd", rank: 3 },
          { userId: "dan", rank: 4 },
        ],
      },
      DEFAULT_CUTOVER,
    );
    expect(of(trophies, "manager")).toEqual(["ana:gold", "bob:gold", "cyd:bronze"]);
    expect(trophies[0]).toMatchObject({ season: 2026, animal: "lievre", leagueName: "Mercato" });
  });
});

describe("championshipTrophies (#2341, #2344)", () => {
  it("gives the winner a gold fox named after the championship, shared on a tie", () => {
    const trophies = championshipTrophies("pentathlon", 2027, {
      competitionId: "C",
      competitionName: "Mondiaux de Pékin",
      winnerIds: ["ana", "bob"],
    });
    expect(of(trophies, "pentathlon")).toEqual(["ana:gold", "bob:gold"]);
    expect(trophies[0]).toMatchObject({
      season: 2027,
      leagueId: "C",
      leagueName: "Mondiaux de Pékin",
      animal: "renard",
    });
    // Not a league: no moment in a feed.
    expect(trophyMoments(trophies, trophies)).toEqual([]);
  });
  it("gives the winner of « Ma sélection » a gold hare", () => {
    const game = { competitionId: "C", competitionName: "Mondiaux de Pékin", winnerIds: ["ana"] };
    const [trophy] = championshipTrophies("national_team", 2027, game);
    expect(trophy).toMatchObject({ kind: "national_team", metal: "gold", animal: "lievre" });
  });
});

describe("generalTrophies", () => {
  it("gives the laurels to the top 10 of the season, ties sharing them", () => {
    const lines = Array.from({ length: 12 }, (_, i) => line(`p${i + 1}`, 100 - i));
    lines.push(line("p0", 99)); // tied with p2 on the 2nd place
    const trophies = generalTrophies(2026, lines);
    const metals = Object.fromEntries(trophies.map((t) => [t.userId, t.metal]));
    expect(metals).toMatchObject({ p1: "gold", p0: "silver", p2: "silver", p3: "bronze" });
    expect(metals.p9).toBe("bronze");
    expect(metals.p10).toBeUndefined();
    expect(trophies).toHaveLength(10);
  });

  it("never gives a laurel to a player without any point", () => {
    expect(generalTrophies(2026, [line("ana", 0)])).toEqual([]);
  });
});

describe("witnessTrophies", () => {
  const meeting = (lines: TrophyLine[]) => ({ lines });

  it("goes to the players ahead of the FrenchTrack account in one competition, once a season", () => {
    const trophies = witnessTrophies(2026, "ft", [
      meeting([line("ana", 30), line("ft", 20), line("bob", 10)]),
      meeting([line("ana", 30), line("ft", 20), line("bob", 25)]),
    ]);
    expect(of(trophies, "witness")).toEqual(["ana", "bob"]);
  });

  it("is not won when tied with the account", () => {
    const trophies = witnessTrophies(2026, "ft", [meeting([line("ana", 20), line("ft", 20)])]);
    expect(trophies).toEqual([]);
  });

  it("is not offered without a designated account, nor when it did not play", () => {
    expect(witnessTrophies(2026, null, [meeting([line("ana", 30)])])).toEqual([]);
    expect(witnessTrophies(2026, "ft", [meeting([line("ana", 30)])])).toEqual([]);
  });
});

describe("trophyShelves", () => {
  const trophy = (over: Partial<Trophy>): Trophy => ({
    userId: "ana",
    season: 2026,
    kind: "league",
    metal: "gold",
    leagueId: "L",
    leagueName: "B",
    animal: "guepard",
    ...over,
  });

  it("puts one shelf per season, the latest first, the finest trophies first", () => {
    const shelves = trophyShelves([
      trophy({ season: 2025, kind: "chrono", metal: null }),
      trophy({ metal: "bronze", leagueName: "A" }),
      trophy({ kind: "witness", metal: null, leagueId: null, leagueName: null }),
      trophy({ kind: "general", metal: "silver", leagueId: null, leagueName: null }),
      trophy({ metal: "gold", leagueName: "C" }),
    ]);
    expect(shelves.map((s) => s.season)).toEqual([2026, 2025]);
    expect(shelves[0]!.trophies.map((t) => `${t.kind}:${t.metal}:${t.leagueName}`)).toEqual([
      "general:silver:null",
      "league:gold:C",
      "league:bronze:A",
      "witness:null:null",
    ]);
  });

  it("has no shelf without a trophy", () => {
    expect(trophyShelves([])).toEqual([]);
  });
});

describe("freshTrophies (#1134)", () => {
  const trophy = (over: Partial<Trophy>): Trophy => ({
    userId: "ana",
    season: 2026,
    kind: "league",
    metal: "gold",
    leagueId: "L",
    leagueName: "Les copains",
    animal: "guepard",
    ...over,
  });

  it("announces a trophy absent before the draw", () => {
    const won = trophy({});
    expect(freshTrophies([], [won])).toEqual([won]);
  });

  it("does not announce a trophy already there, even drawn twice", () => {
    const won = trophy({});
    expect(freshTrophies([won], [won, { ...won }])).toEqual([]);
  });

  it("announces a trophy now in another metal, never one taken back", () => {
    const silver = trophy({ metal: "silver" });
    const gold = trophy({ metal: "gold" });
    expect(freshTrophies([silver], [gold])).toEqual([gold]);
    expect(freshTrophies([gold], [])).toEqual([]);
  });
});

describe("trophyMoments (#1134)", () => {
  const trophy = (over: Partial<Trophy>): Trophy => ({
    userId: "ana",
    season: 2026,
    kind: "league",
    metal: "gold",
    leagueId: "L",
    leagueName: "Les copains",
    animal: "guepard",
    ...over,
  });
  const podium = [
    trophy({ userId: "cyd", metal: "bronze" }),
    trophy({ userId: "ana", metal: "gold" }),
    trophy({ userId: "bob", metal: "silver" }),
  ];

  it("tells a whole final podium in one moment of its league, gold first", () => {
    expect(trophyMoments(podium, podium)).toEqual([
      {
        feed: "league",
        leagueId: "L",
        key: "trophy:2026:league:L",
        userId: "ana",
        trophy: "league",
        season: 2026,
        animal: "guepard",
        podium: [
          { userId: "ana", metal: "gold" },
          { userId: "bob", metal: "silver" },
          { userId: "cyd", metal: "bronze" },
        ],
      },
    ]);
  });

  it("tells a podium made again as an update naming nobody (#1316)", () => {
    // Given ana, bob, cyd announced; ana excluded, dan enters the podium
    const after = [
      trophy({ userId: "bob", metal: "gold" }),
      trophy({ userId: "cyd", metal: "silver" }),
      trophy({ userId: "dan", metal: "bronze" }),
    ];

    expect(trophyMoments(after, after, podium)).toEqual([
      {
        feed: "league",
        leagueId: "L",
        key: "trophy:2026:league:L:updated:bob,cyd,dan",
        userId: "bob",
        trophy: "league",
        season: 2026,
        animal: "guepard",
        updated: true,
      },
    ]);
  });

  it("tells the Manager podium in the feed of the Manager league", () => {
    const manager = trophy({ kind: "manager", leagueId: "M", animal: "lievre" });
    expect(trophyMoments([manager], [manager])).toMatchObject([
      { feed: "manager", leagueId: "M", key: "trophy:2026:manager:M", trophy: "manager" },
    ]);
  });

  it("tells each Chrono figé and Record de ligue with its points", () => {
    const chrono = trophy({ kind: "chrono", metal: null, animal: null, points: 84 });
    const record = trophy({
      userId: "bob",
      kind: "record",
      metal: null,
      animal: null,
      points: 212,
    });
    expect(trophyMoments([chrono, record], [chrono, record])).toEqual([
      {
        feed: "league",
        leagueId: "L",
        key: "trophy:2026:chrono:L:ana",
        userId: "ana",
        trophy: "chrono",
        season: 2026,
        points: 84,
      },
      {
        feed: "league",
        leagueId: "L",
        key: "trophy:2026:record:L:bob",
        userId: "bob",
        trophy: "record",
        season: 2026,
        points: 212,
      },
    ]);
  });

  it("has no moment for the general ranking nor the Témoin d'or", () => {
    const general = trophy({ kind: "general", leagueId: null, leagueName: null, animal: null });
    const witness = trophy({
      kind: "witness",
      metal: null,
      leagueId: null,
      leagueName: null,
      animal: null,
    });
    expect(trophyMoments([general, witness], [general, witness])).toEqual([]);
  });
});

describe("invariants", () => {
  const lines = fc.array(
    fc.record({
      userId: fc.constantFrom("ana", "bob", "cyd", "dan", "eve"),
      points: fc.integer({ min: 0, max: 28 }),
      day: fc.constantFrom("2026-06-01", "2026-07-01", "2026-08-01"),
    }),
    { maxLength: 30 },
  );
  const toLines = (raw: { userId: string; points: number; day: string }[]) =>
    raw.map((r) => line(r.userId, r.points, r.day, `meeting-${r.day}`));
  const competitions = ["2026-06-01", "2026-07-01", "2026-08-01"].map((d) => ({
    slug: `meeting-${d}`,
    endsOn: d,
  }));
  const keys = (t: Trophy[]) => t.map(trophyKey).sort();

  it("does not depend on the order the score lines arrive in", () => {
    fc.assert(
      fc.property(lines, (raw) => {
        const forward = leagueTrophies(league(toLines(raw), { competitions }));
        const backward = leagueTrophies(league(toLines(raw).reverse(), { competitions }));
        expect(keys(backward)).toEqual(keys(forward));
      }),
    );
  });

  it("never gives a player the same trophy twice", () => {
    fc.assert(
      fc.property(lines, (raw) => {
        const all = [
          ...leagueTrophies(league(toLines(raw), { competitions })),
          ...generalTrophies(2026, toLines(raw)),
        ];
        expect(new Set(all.map(trophyKey)).size).toBe(all.length);
      }),
    );
  });
});

describe("the podium after an exclusion (#1316)", () => {
  const lines = [line("ana", 30), line("bob", 20), line("cyd", 10), line("dan", 5), line("eve", 2)];
  const members = ["ana", "bob", "cyd", "dan", "eve"];

  it("moves the next ones up and tells each place where it was", () => {
    const preview = exclusionPodium(lines, members, ["ana"]);

    expect(preview.after).toEqual([
      { userId: "bob", rank: 1, points: 20, rankBefore: 2 },
      { userId: "cyd", rank: 2, points: 10, rankBefore: 3 },
      { userId: "dan", rank: 3, points: 5, rankBefore: 4 },
    ]);
    expect(preview.before.map((p) => p.userId)).toEqual(["ana", "bob", "cyd"]);
    expect(preview.excludedRanks).toEqual([{ userId: "ana", rank: 1 }]);
    expect(preview.players).toBe(5);
  });

  it("leaves out several linked accounts at once", () => {
    const preview = exclusionPodium(lines, members, ["ana", "cyd"]);

    expect(preview.after.map((p) => [p.userId, p.rank, p.rankBefore])).toEqual([
      ["bob", 1, 2],
      ["dan", 2, 4],
      ["eve", 3, 5],
    ]);
  });

  it("changes nothing on the podium for a player below it", () => {
    const preview = exclusionPodium(lines, members, ["eve"]);

    expect(preview.after).toEqual(preview.before);
    expect(preview.excludedRanks).toEqual([{ userId: "eve", rank: 5 }]);
  });

  it("never puts a player without any point on the podium", () => {
    const preview = exclusionPodium(
      [line("ana", 30), line("bob", 20)],
      ["ana", "bob", "cyd"],
      ["ana"],
    );

    expect(preview.after.map((p) => p.userId)).toEqual(["bob"]);
  });

  it("ranks every player with a line when no members are given (the general ranking)", () => {
    const preview = exclusionPodium(lines, null, ["bob"]);

    expect(preview.after.map((p) => p.userId)).toEqual(["ana", "cyd", "dan"]);
    expect(preview.excludedRanks).toEqual([{ userId: "bob", rank: 2 }]);
  });

  it("gives no rank to an excluded player outside the ranking", () => {
    expect(exclusionPodium(lines, members, ["zoe"]).excludedRanks).toEqual([
      { userId: "zoe", rank: null },
    ]);
  });
});
