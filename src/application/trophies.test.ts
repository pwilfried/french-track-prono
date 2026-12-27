import { describe, expect, it } from "vitest";

import type { DisciplineFamily } from "@/domain/discipline";
import { DEFAULT_CUTOVER } from "@/domain/season";
import { trophyKey, type Trophy, type TrophyMoment } from "@/domain/trophies";

import { UseCaseError } from "./errors";
import type { GameMoment } from "@/domain/game-moments";
import { DEFAULT_OUTFIT } from "@/domain/outfit";
import type { GameMomentRepository } from "./game-moments";
import { getLeagueRanking, type RankingLine, type RankingRepository } from "./rankings";
import type { SeasonRepository } from "./season";
import {
  awardDueTrophies,
  awardSeasonTrophies,
  getNewTrophies,
  getTrophyShowcase,
  markTrophiesSeen,
  setTrophyWitness,
  type SeasonFacts,
  type TrophyRepository,
} from "./trophies";

/** Score lines by competition slug. */
const createInMemoryRankingRepository = (
  byCompetition: Record<string, RankingLine[]>,
): RankingRepository => ({
  async competitionLines(slug) {
    return (byCompetition[slug] ?? []).map((l) => ({ ...l }));
  },
});

/**
 * A fake of the trophy port: the facts of each season, admins only for drawing; an announcement
 * (moment or news) made twice is kept once, as in the database.
 */
function createInMemoryTrophyStore(fixture: {
  players: Record<string, string>;
  admins: string[];
  facts: Record<number, Omit<SeasonFacts, "witnessId">>;
  trophies?: Trophy[];
}) {
  let trophies: Trophy[] = [...(fixture.trophies ?? [])];
  let witnessId: string | null = null;
  // Celebrated (#1135), as `trophyKey|metal`: the fixture's trophies were won before.
  const seenKeys = new Set((fixture.trophies ?? []).map((t) => `${trophyKey(t)}|${t.metal ?? ""}`));
  const moments = new Map<string, TrophyMoment>();
  const news = new Map<string, Trophy>();
  return {
    all: () => trophies,
    moments: () => [...moments.values()],
    news: () => [...news.values()],
    session(userId: string): TrophyRepository {
      const admin = () => {
        if (!fixture.admins.includes(userId)) throw new UseCaseError("NOT_ADMIN");
      };
      return {
        async seasonFacts(season) {
          admin();
          const none = { competitions: [], leagues: [], manager: [] };
          return { ...(fixture.facts[season] ?? none), witnessId };
        },
        async seasonTrophies(season) {
          admin();
          return trophies.filter((t) => t.season === season);
        },
        async replaceSeason(season, next, announcements) {
          admin();
          trophies = [...trophies.filter((t) => t.season !== season), ...next];
          for (const m of announcements.moments) {
            const key = `${m.feed}|${m.leagueId}|${m.key}`;
            if (!moments.has(key)) moments.set(key, m);
          }
          for (const t of announcements.news) {
            const key = `${trophyKey(t)}|${t.metal ?? ""}`;
            if (!news.has(key)) news.set(key, t);
          }
        },
        async ofPlayer(playerId) {
          return trophies.filter((t) => t.userId === playerId);
        },
        async unseen(playerId) {
          return trophies.filter(
            (t) => t.userId === playerId && !seenKeys.has(`${trophyKey(t)}|${t.metal ?? ""}`),
          );
        },
        async markSeen() {
          for (const t of trophies)
            if (t.userId === userId) seenKeys.add(`${trophyKey(t)}|${t.metal ?? ""}`);
        },
        async witness() {
          return witnessId ? fixture.players[witnessId]! : null;
        },
        async setWitness(pseudo) {
          admin();
          if (!pseudo) {
            witnessId = null;
            return "cleared";
          }
          const found = Object.keys(fixture.players).find(
            (id) => fixture.players[id]!.toLowerCase() === pseudo.toLowerCase(),
          );
          if (!found) return "unknown";
          witnessId = found;
          return "saved";
        },
      };
    },
  };
}

const line = (
  userId: string,
  points: number,
  day: string,
  family: DisciplineFamily = "throws",
): RankingLine => ({
  userId,
  pseudo: userId,
  outfit: { ...DEFAULT_OUTFIT, number: 1, color: "blue" },
  points,
  reasons: [],
  eventId: `${day}-${userId}-${points}`,
  eventStartsAt: `${day}T18:00:00.000Z`,
  eventLockAt: `${day}T17:00:00.000Z`,
  eventFamily: family,
});

/** The athletics season, from 1 October (#1225). */
const seasons: SeasonRepository = {
  cutover: async () => DEFAULT_CUTOVER,
  setCutover: async () => {},
};

const players = {
  adm: "Arbitre",
  ana: "Ana",
  bob: "Bob",
  cyd: "Cyd",
  dan: "Dan",
  ft: "FrenchTrack",
};
const joined = "2026-01-01T00:00:00.000Z";
const member = (userId: string, joinedAt = joined) => ({ userId, joinedAt });

/**
 * The 2025-26 season (2026): « Les lanceurs » plays « Meeting de juin » (over) with ana, bob, cyd
 * and dan; « Ligue de septembre » plays « Meeting de septembre » too, not over on 2026-08-14. The
 * FrenchTrack account `ft` played in June. Mercato, a Manager league, ended in July.
 */
function world(
  trophies: Trophy[] = [],
  options: {
    closedA?: boolean;
    /** The FrenchTrack account plays « Les lanceurs » too: five players. */
    ftInL?: boolean;
    exclusions?: SeasonFacts["exclusions"];
    pentathlons?: SeasonFacts["pentathlons"];
    nationalTeams?: SeasonFacts["nationalTeams"];
  } = {},
) {
  const june = { slug: "meeting-juin", endsOn: "2026-06-14" };
  const september = { slug: "meeting-septembre", endsOn: "2026-09-26" };
  const facts: Omit<SeasonFacts, "witnessId"> = {
    competitions: [june, september],
    leagues: [
      {
        id: "L",
        name: "Les lanceurs",
        members: ["ana", "bob", "cyd", "dan", ...(options.ftInL ? ["ft"] : [])].map((id) =>
          member(id),
        ),
        competitions: [{ ...june, addedAt: null }],
        families: [],
      },
      {
        id: "A",
        name: "Ligue de septembre",
        members: ["ana", "bob", "cyd", "dan"].map((id) => member(id)),
        competitions: [
          { ...june, addedAt: null },
          { ...september, addedAt: null },
        ],
        families: [],
        closed: options.closedA,
      },
    ],
    manager: [
      {
        leagueId: "M",
        leagueName: "Mercato",
        endedAt: "2026-07-20T10:00:00.000Z",
        standings: [
          { userId: "bob", rank: 1 },
          { userId: "ana", rank: 2 },
        ],
      },
    ],
    ...(options.exclusions ? { exclusions: options.exclusions } : {}),
    ...(options.pentathlons ? { pentathlons: options.pentathlons } : {}),
    ...(options.nationalTeams ? { nationalTeams: options.nationalTeams } : {}),
  };
  const store = createInMemoryTrophyStore({
    players,
    admins: ["adm"],
    facts: { 2026: facts },
    trophies,
  });
  const ranking = createInMemoryRankingRepository({
    "meeting-juin": [
      line("ana", 20, "2026-06-13"),
      line("ana", 12, "2026-06-14"),
      line("bob", 25, "2026-06-14"),
      line("cyd", 10, "2026-06-13"),
      line("dan", 2, "2026-06-13"),
      line("ft", 15, "2026-06-13"),
    ],
  });
  const ports = (today: string) => ({
    trophies: store.session("adm"),
    ranking,
    seasons,
    today: () => today,
  });
  const award = (today: string) => awardSeasonTrophies(ports(today)).execute({ season: 2026 });
  const daily = (today: string) => awardDueTrophies(ports(today)).execute();
  /** The admin excludes (or takes back) players from the rankings of 2026 (#1316). */
  const exclude = (exclusions: NonNullable<SeasonFacts["exclusions"]>) => {
    facts.exclusions = exclusions;
  };
  return { store, award, daily, ports, exclude };
}

const summary = (
  trophies: { userId: string; kind: string; metal: string | null; leagueId: string | null }[],
) => trophies.map((t) => [t.userId, t.kind, t.metal ?? "-", t.leagueId ?? "-"].join(" ")).sort();

describe("awardSeasonTrophies", () => {
  it("awards the podium and the feats of a finished league and the Manager podium", async () => {
    // Given the June meeting is over, September still to come
    const { store, award } = world();

    // When the admin draws the 2026 trophies on 14 Aug.
    await award("2026-08-14");

    // Then « Les lanceurs » has its podium (the bear: throws) and its Chrono figé,
    // « Ligue de septembre » nothing yet, the general ranking nothing before the season is over
    expect(summary(store.all())).toEqual([
      "ana league gold L",
      "ana manager silver M",
      "bob chrono - L",
      "bob league silver L",
      "bob manager gold M",
      "cyd league bronze L",
    ]);
    expect(store.all().find((t) => t.kind === "league")?.animal).toBe("ours");
  });

  it("awards the podium of a league its admin closed before its last competition (#1200)", async () => {
    // Given « Ligue de septembre » closed by its admin in August
    const { store, award } = world([], { closedA: true });

    // When the admin draws the 2026 trophies on 14 Aug.
    await award("2026-08-14");

    // Then its ranking is final: it has its podium, before September
    expect(summary(store.all().filter((t) => t.kind === "league" && t.leagueId === "A"))).toEqual([
      "ana league gold A",
      "bob league silver A",
      "cyd league bronze A",
    ]);
  });

  it("keeps a trophy for the players tied first of a pentathlon, announced once (#2341)", async () => {
    // Given a championship whose final ranking is computed, ana and cyd tied first
    const { store, award } = world([], {
      pentathlons: [{ competitionId: "C", competitionName: "Mondiaux", winnerIds: ["ana", "cyd"] }],
    });

    // When the trophies are drawn twice
    await award("2026-08-14");
    const { fresh } = await award("2026-08-14");

    // Then each has one, and the second draw announces nothing
    const won = store.all().filter((t) => t.kind === "pentathlon");
    expect(summary(won)).toEqual(["ana pentathlon gold C", "cyd pentathlon gold C"]);
    expect(store.news().filter((t) => t.kind === "pentathlon")).toHaveLength(2);
    expect(fresh).toEqual([]);
  });

  it("gives the trophy of « Ma sélection » once the championship is over, and follows a correction (#2344)", async () => {
    // Given a championship ending on 14 Aug., ana first
    const game = { competitionId: "C", competitionName: "Mondiaux", endsOn: "2026-08-14" };
    const nationalTeams = [{ ...game, winnerIds: ["ana"] }];
    const { store, award } = world([], { nationalTeams });
    const won = () => summary(store.all().filter((t) => t.kind === "national_team"));

    // When the trophies are drawn on its last day, then nothing
    await award("2026-08-14");
    expect(won()).toEqual([]);

    // The day after, ana has it
    await award("2026-08-15");
    expect(won()).toEqual(["ana national_team gold C"]);
  });

  it("gives the Témoin d'or to the players ahead of the FrenchTrack account once it is set", async () => {
    const { store, award } = world();
    await award("2026-08-14");
    expect(store.all().some((t) => t.kind === "witness")).toBe(false);

    await setTrophyWitness({ trophies: store.session("adm") }).execute({ pseudo: "frenchtrack" });
    await award("2026-08-14");

    expect(summary(store.all().filter((t) => t.kind === "witness"))).toEqual([
      "ana witness - -",
      "bob witness - -",
    ]);
  });

  it("awards the laurels of the general ranking once the season is over, without duplicates", async () => {
    const { store, award } = world();

    await award("2026-10-02");
    await award("2026-10-02");

    const general = summary(store.all().filter((t) => t.kind === "general"));
    expect(general).toEqual([
      "ana general gold -",
      "bob general silver -",
      "cyd general bronze -",
      "dan general bronze -",
      "ft general silver -",
    ]);
    // « Ligue de septembre » is over too: its podium is counted once.
    expect(store.all().filter((t) => t.kind === "league" && t.leagueId === "A")).toHaveLength(3);
    expect(store.all().filter((t) => t.kind === "league" && t.userId === "bob")).toHaveLength(2);
  });

  it("publishes the podium of the season in the community once the season is over (#1992)", async () => {
    const { ports } = world();
    const published: { season: number; moments: GameMoment[] }[] = [];
    const gameMoments = {
      async season() {
        return { podium: [{ id: "ana", points: 32, rank: 1 }], clubs: [] };
      },
      async publishSeason(season: number, moments: GameMoment[]) {
        published.push({ season, moments });
        return moments.length;
      },
    } as unknown as GameMomentRepository;

    await awardSeasonTrophies({ ...ports("2026-08-14"), gameMoments }).execute({ season: 2026 });
    expect(published).toEqual([]);

    await awardSeasonTrophies({ ...ports("2026-10-02"), gameMoments }).execute({ season: 2026 });
    expect(published.map((p) => p.moments.map((m) => [m.key, m.day]))).toEqual([
      [["season_podium:2026", "2026-09-30"]],
    ]);
  });

  it("counts only the predictions a member made after joining the league", async () => {
    const late = createInMemoryTrophyStore({
      players,
      admins: ["adm"],
      facts: {
        2026: {
          competitions: [{ slug: "meeting-juin", endsOn: "2026-06-14" }],
          leagues: [
            {
              id: "L",
              name: "Les lanceurs",
              members: [
                member("ana", "2026-06-14T00:00:00.000Z"),
                member("bob"),
                member("cyd"),
                member("dan"),
              ],
              competitions: [{ slug: "meeting-juin", endsOn: "2026-06-14", addedAt: null }],
              families: [],
            },
          ],
          manager: [],
        },
      },
    });
    await awardSeasonTrophies({
      trophies: late.session("adm"),
      ranking: createInMemoryRankingRepository({
        "meeting-juin": [
          line("ana", 20, "2026-06-13"),
          line("ana", 12, "2026-06-14"),
          line("bob", 25, "2026-06-14"),
          line("cyd", 10, "2026-06-13"),
          line("dan", 2, "2026-06-13"),
        ],
      }),
      seasons,
      today: () => "2026-08-14",
    }).execute({ season: 2026 });

    // ana's 20 points of the 13th came before she joined: 12 only, behind bob.
    expect(summary(late.all().filter((t) => t.kind === "league"))).toEqual([
      "ana league silver L",
      "bob league gold L",
      "cyd league bronze L",
    ]);
  });

  it("counts the jokers played in the league: a double puts a member on the top step", async () => {
    // Given the June meeting: without a joker ana has 32 points, bob 25
    const league = (jokerPlays: SeasonFacts["leagues"][number]["jokerPlays"]) =>
      createInMemoryTrophyStore({
        players,
        admins: ["adm"],
        facts: {
          2026: {
            competitions: [{ slug: "meeting-juin", endsOn: "2026-06-14" }],
            leagues: [
              {
                id: "L",
                name: "Les lanceurs",
                members: ["ana", "bob", "cyd", "dan"].map((id) => member(id)),
                competitions: [{ slug: "meeting-juin", endsOn: "2026-06-14", addedAt: null }],
                families: [],
                jokerPlays,
              },
            ],
            manager: [],
          },
        },
      });
    const bobLine = { ...line("bob", 25, "2026-06-14"), jokers: { double: 50 } };
    const draw = async (store: ReturnType<typeof league>) => {
      await awardSeasonTrophies({
        trophies: store.session("adm"),
        ranking: createInMemoryRankingRepository({
          "meeting-juin": [
            line("ana", 20, "2026-06-13"),
            line("ana", 12, "2026-06-14"),
            bobLine as RankingLine,
            line("cyd", 10, "2026-06-13"),
            line("dan", 2, "2026-06-13"),
          ],
        }),
        seasons,
        today: () => "2026-08-14",
      }).execute({ season: 2026 });
      return summary(store.all().filter((t) => t.kind === "league"));
    };

    // When bob played his double on his 25 points, then when no joker was played
    const withJoker = await draw(
      league([{ userId: "bob", eventId: bobLine.eventId, joker: "double" }]),
    );
    const without = await draw(league(undefined));

    // Then bob wins the league only with the joker
    expect(withJoker).toEqual(["ana league silver L", "bob league gold L", "cyd league bronze L"]);
    expect(without).toEqual(["ana league gold L", "bob league silver L", "cyd league bronze L"]);
  });

  it("counts a sabotage and a chrono like the league's ranking (#1271)", async () => {
    // Given one throw of the June meeting won in 70.00 m: ana 30 points, bob 20, cyd 10, dan 2;
    // cyd sabotages ana, bob put down 70.10 m with his chrono
    const throwLine = (userId: string, points: number): RankingLine => ({
      ...line(userId, points, "2026-06-13"),
      eventId: "javelin",
      competitionSlug: "meeting-juin",
      winnerMark: 70,
      chronoMargin: 0.1,
    });
    const lines = ["ana:30", "bob:20", "cyd:10", "dan:2"].map((p) => {
      const [userId, points] = p.split(":");
      return throwLine(userId!, Number(points));
    });
    const jokerPlays = [
      { userId: "cyd", eventId: "javelin", joker: "sabotage" as const, target: "ana" },
      { userId: "bob", eventId: "javelin", joker: "chrono" as const, mark: 70.1 },
    ];
    const members = ["ana", "bob", "cyd", "dan"].map((id) => member(id));
    const store = createInMemoryTrophyStore({
      players,
      admins: ["adm"],
      facts: {
        2026: {
          competitions: [{ slug: "meeting-juin", endsOn: "2026-06-14" }],
          leagues: [
            {
              id: "L",
              name: "Les lanceurs",
              members,
              competitions: [{ slug: "meeting-juin", endsOn: "2026-06-14", addedAt: null }],
              families: [],
              jokerPlays,
            },
          ],
          manager: [],
        },
      },
    });
    const ranking = createInMemoryRankingRepository({ "meeting-juin": lines });

    // When the trophies are drawn and the league's ranking is read
    await awardSeasonTrophies({
      trophies: store.session("adm"),
      ranking,
      seasons,
      today: () => "2026-08-14",
    }).execute({ season: 2026 });
    const rows = await getLeagueRanking({
      ranking,
      leagues: {
        members: async () =>
          members.map((m) => ({
            ...m,
            pseudo: m.userId,
            outfit: { ...DEFAULT_OUTFIT, number: 1, color: "blue" },
          })),
      },
      jokers: { plays: async () => jokerPlays },
    }).execute({ leagueId: "L", competitionSlugs: ["meeting-juin"] });

    // Then bob (20 + 15) leads ana (30 halved) in both, cyd third
    expect(rows.map((r) => [r.userId, r.points])).toEqual([
      ["bob", 35],
      ["ana", 15],
      ["cyd", 10],
      ["dan", 2],
    ]);
    expect(summary(store.all().filter((t) => t.kind === "league"))).toEqual([
      "ana league silver L",
      "bob league gold L",
      "cyd league bronze L",
    ]);
  });

  it("refuses a player who is not an admin", async () => {
    const { store } = world();
    await expect(
      awardSeasonTrophies({
        trophies: store.session("ana"),
        ranking: createInMemoryRankingRepository({}),
        seasons,
        today: () => "2026-08-14",
      }).execute({ season: 2026 }),
    ).rejects.toMatchObject({ code: "NOT_ADMIN" });
  });
});

describe("announcing the fresh trophies (#1134)", () => {
  const won = (over: Partial<Trophy>): Trophy => ({
    userId: "ana",
    season: 2026,
    kind: "league",
    metal: "gold",
    leagueId: "L",
    leagueName: "Les lanceurs",
    animal: "ours",
    ...over,
  });

  it("announces only the new trophies: not one already there, not one taken back", async () => {
    // Given ana already holds the gold of « Les lanceurs », and dan a Chrono figé he loses
    const { store, award } = world([
      won({}),
      won({ userId: "dan", kind: "chrono", metal: null, animal: null }),
    ]);

    // When the 2026 trophies are drawn on 14 Aug.
    const { fresh } = await award("2026-08-14");

    // Then the new ones are notified, not ana's gold, not dan's lost Chrono figé
    expect(summary(fresh)).toEqual([
      "ana manager silver M",
      "bob chrono - L",
      "bob league silver L",
      "bob manager gold M",
      "cyd league bronze L",
    ]);
    expect(summary(store.news())).toEqual(summary(fresh));
    expect(store.all().some((t) => t.userId === "dan")).toBe(false);
  });

  it("tells the whole podium in one moment of the league, the feats one by one", async () => {
    // Given the June meeting is over
    const { store, award } = world();

    // When the trophies are drawn
    await award("2026-08-14");

    // Then « Les lanceurs » gets one podium moment and the Chrono figé, Mercato its podium
    expect(store.moments().map((m) => `${m.feed} ${m.leagueId} ${m.key}`)).toEqual([
      "league L trophy:2026:league:L",
      "league L trophy:2026:chrono:L:bob",
      "manager M trophy:2026:manager:M",
    ]);
    expect(store.moments()[0]!.podium).toEqual([
      { userId: "ana", metal: "gold" },
      { userId: "bob", metal: "silver" },
      { userId: "cyd", metal: "bronze" },
    ]);
    expect(store.moments()[1]!.points).toBe(25);
  });

  it("gives the general ranking and the Témoin d'or a notification but no moment", async () => {
    const { store, award } = world();
    await setTrophyWitness({ trophies: store.session("adm") }).execute({ pseudo: "frenchtrack" });

    await award("2026-10-02");

    const kinds = (list: { kind?: string; trophy?: string }[]) =>
      new Set(list.map((t) => t.kind ?? t.trophy));
    expect(kinds(store.news())).toContain("general");
    expect(kinds(store.news())).toContain("witness");
    expect(kinds(store.moments())).not.toContain("general");
    expect(kinds(store.moments())).not.toContain("witness");
  });
});

describe("excluding a cheater from a season ranking (#1316)", () => {
  const leaguePodium = (trophies: Trophy[]) =>
    summary(trophies.filter((t) => t.kind === "league" && t.leagueId === "L"));

  it("makes the podium of the league again without the player excluded, without duplicates", async () => {
    // Given « Les lanceurs » with five players, its podium drawn: ana, bob, ft
    const { store, award, exclude } = world([], { ftInL: true });
    await award("2026-08-14");
    expect(leaguePodium(store.all())).toEqual([
      "ana league gold L",
      "bob league silver L",
      "ft league bronze L",
    ]);

    // When the admin excludes ana from the league ranking and the trophies are drawn again
    exclude([{ userId: "ana", leagueId: "L" }]);
    const { fresh } = await award("2026-08-14");

    // Then bob moves up to gold, ft to silver, cyd enters the podium; ana keeps her Manager silver
    expect(leaguePodium(store.all())).toEqual([
      "bob league gold L",
      "cyd league bronze L",
      "ft league silver L",
    ]);
    expect(summary(fresh)).toEqual([
      "bob league gold L",
      "cyd league bronze L",
      "ft league silver L",
    ]);
    expect(
      store
        .all()
        .filter((t) => t.userId === "ana")
        .map((t) => t.kind),
    ).toEqual(["manager"]);
  });

  it("tells the league the podium changed, without naming anybody", async () => {
    // Given the podium of « Les lanceurs » announced
    const { store, award, exclude } = world([], { ftInL: true });
    await award("2026-08-14");

    // When ana is excluded and the trophies are drawn again
    exclude([{ userId: "ana", leagueId: "L" }]);
    await award("2026-08-14");

    // Then the feed gets one « Podium mis à jour » moment, with no podium (no names)
    const updated = store.moments().filter((m) => m.updated);
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ feed: "league", leagueId: "L", trophy: "league" });
    expect(updated[0]!.podium).toBeUndefined();
    expect(updated[0]!.userId).not.toBe("ana");
  });

  it("leaves a player excluded from the general ranking out of its laurels only", async () => {
    // Given ana excluded from the general ranking of 2026
    const { store, award } = world([], { exclusions: [{ userId: "ana", leagueId: null }] });

    // When the season is over and drawn
    await award("2026-10-02");

    // Then she has no laurels, but keeps the podium of her league
    const ana = store.all().filter((t) => t.userId === "ana");
    expect(ana.some((t) => t.kind === "general")).toBe(false);
    expect(ana.some((t) => t.kind === "league" && t.leagueId === "L")).toBe(true);
    expect(store.all().some((t) => t.kind === "general" && t.userId === "bob")).toBe(true);
  });

  it("gives the trophies of before back once the exclusion is undone", async () => {
    // Given the podium drawn, then ana excluded and the podium made again
    const { store, award, exclude } = world([], { ftInL: true });
    await award("2026-08-14");
    const before = summary(store.all());
    exclude([{ userId: "ana", leagueId: "L" }]);
    await award("2026-08-14");

    // When the exclusion is undone and the trophies drawn again
    exclude([]);
    await award("2026-08-14");

    // Then the trophies are those of before
    expect(summary(store.all())).toEqual(before);
  });

  it("does not draw a past season again when an account is deleted", async () => {
    // Given the 2026 season drawn once over
    const { store, daily } = world();
    await daily("2026-10-02");
    const season2026 = summary(store.all().filter((t) => t.season === 2026));

    // When, in November, the daily draw runs (an account deleted since takes its lines away)
    const drawn = await daily("2026-11-15");

    // Then only the season running is drawn: the podiums of 2026 are not made again
    expect(drawn.map((d) => d.season)).toEqual([2027]);
    expect(summary(store.all().filter((t) => t.season === 2026))).toEqual(season2026);
  });
});

describe("awardDueTrophies (#1134)", () => {
  it("draws the current season every day, and the one just over in October", async () => {
    const { store, daily } = world();

    expect((await daily("2026-08-14")).map((d) => d.season)).toEqual([2026]);
    expect(store.all().some((t) => t.kind === "general")).toBe(false);

    expect((await daily("2026-10-02")).map((d) => d.season)).toEqual([2026, 2027]);
    expect(store.all().some((t) => t.kind === "general" && t.season === 2026)).toBe(true);
  });

  it("run twice, adds no trophy and announces nothing again", async () => {
    // Given the daily draw ran once
    const { store, daily } = world();
    await daily("2026-08-14");
    const trophies = summary(store.all());
    const announced = { moments: store.moments().length, news: store.news().length };

    // When it runs again
    const again = await daily("2026-08-14");

    // Then nothing is new
    expect(again).toEqual([{ season: 2026, awarded: trophies.length, fresh: 0 }]);
    expect(summary(store.all())).toEqual(trophies);
    expect({ moments: store.moments().length, news: store.news().length }).toEqual(announced);
  });
});

describe("getTrophyShowcase", () => {
  it("shows a player one shelf per season, the latest first", async () => {
    const { store, award } = world();
    await award("2026-08-14");

    const shelves = await getTrophyShowcase({ trophies: store.session("bob") }).execute({
      userId: "bob",
    });

    expect(shelves).toHaveLength(1);
    expect(shelves[0]!.season).toBe(2026);
    expect(shelves[0]!.trophies.map((t) => t.kind)).toEqual(["league", "manager", "chrono"]);
  });
});

describe("the celebration of new trophies (#1135)", () => {
  it("celebrates a fresh trophy once, then no more", async () => {
    // Given a draw gave bob his trophies
    const { store, award } = world();
    await award("2026-08-14");
    const bob = store.session("bob");

    // When he opens his profile
    const first = await getNewTrophies({ trophies: bob }).execute({ userId: "bob" });
    // and closes the celebration
    await markTrophiesSeen({ trophies: bob }).execute();
    const second = await getNewTrophies({ trophies: bob }).execute({ userId: "bob" });

    // Then they were told once, in the order of the shelf
    expect(first.map((t) => t.kind)).toEqual(["league", "manager", "chrono"]);
    expect(second).toEqual([]);
  });

  it("does not celebrate the trophies won before the celebration existed", async () => {
    const trophy: Trophy = {
      userId: "bob",
      season: 2025,
      kind: "chrono",
      metal: null,
      leagueId: "L",
      leagueName: "Les copains",
      animal: null,
    };
    const store = createInMemoryTrophyStore({
      players: { bob: "Bob" },
      admins: [],
      facts: {},
      trophies: [trophy],
    });

    expect(
      await getNewTrophies({ trophies: store.session("bob") }).execute({ userId: "bob" }),
    ).toEqual([]);
  });

  it("celebrates a trophy again when it changes metal", async () => {
    const { store, award } = world();
    await award("2026-08-14");
    await markTrophiesSeen({ trophies: store.session("bob") }).execute();
    const league = store.all().find((t) => t.userId === "bob" && t.kind === "league")!;

    await store.session("adm").replaceSeason(
      2026,
      store.all().map((t) => (t === league ? { ...t, metal: "bronze" } : t)),
      { moments: [], news: [] },
    );

    const again = await getNewTrophies({ trophies: store.session("bob") }).execute({
      userId: "bob",
    });
    expect(again.map((t) => `${t.kind}:${t.metal}`)).toEqual(["league:bronze"]);
  });

  it("marks only the player's own trophies", async () => {
    const { store, award } = world();
    await award("2026-08-14");

    await markTrophiesSeen({ trophies: store.session("bob") }).execute();

    const others = store.all().filter((t) => t.userId !== "bob");
    expect(others.length).toBeGreaterThan(0);
    const owner = others[0]!.userId;
    expect(
      await getNewTrophies({ trophies: store.session(owner) }).execute({ userId: owner }),
    ).not.toEqual([]);
  });
});

describe("setTrophyWitness", () => {
  it("refuses an unknown or overlong pseudo", async () => {
    const { store } = world();
    const set = setTrophyWitness({ trophies: store.session("adm") });
    await expect(set.execute({ pseudo: "Personne" })).rejects.toMatchObject({
      code: "TROPHY_WITNESS_UNKNOWN",
    });
    await expect(set.execute({ pseudo: "x".repeat(25) })).rejects.toMatchObject({
      code: "TROPHY_WITNESS_UNKNOWN",
    });
    expect(await set.execute({ pseudo: "  " })).toBe("cleared");
  });
});
