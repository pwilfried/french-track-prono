import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import type { LeagueMember, LeagueRepository } from "./leagues";
import {
  getGeneralRanking,
  getClubRanking,
  getLeagueRanking,
  getLeagueStanding,
  getMyEventStandings,
  getMyLeagueEvenings,
  getMyLeaguePlaces,
  getTonightRanking,
  standingIn,
  type RankingLine,
  type RankingRepository,
} from "./rankings";

const line = (
  userId: string,
  points: number,
  perfect = false,
  eventId = "e1",
  eventStartsAt = "2026-11-23T19:00:00.000Z",
): RankingLine => ({
  userId,
  pseudo: userId.toUpperCase(),
  bib: { number: 7, color: "blue" },
  points,
  reasons: perfect ? [{ kind: "perfect_podium" }] : [],
  eventId,
  eventStartsAt,
});
const ranking = (
  lines: RankingLine[],
  byCompetition?: Record<string, RankingLine[]>,
): RankingRepository => ({
  competitionLines: async (slug) => byCompetition?.[slug] ?? lines,
});
const leagues = (members: LeagueMember[] | null): LeagueRepository => ({
  create: async () => Promise.reject(new Error("unused")),
  addCompetition: async () => "added",
  addFamily: async () => "added",
  listPublic: async () => [],
  joinPublic: async () => ({ outcome: "unknown_code" }),
  inviteStatus: async () => "unknown",
  report: async () => "unknown",
  join: async () => ({ outcome: "unknown_code" }),
  listMine: async () => [],
  members: async () => members,
  leave: async () => "left",
  handOver: async () => "done",
  removeMember: async () => "removed",
  changeCode: async () => ({ outcome: "not_owner" }),
  closeLeague: async () => "not_owner",
  reopenLeague: async () => "not_owner",
  listLeft: async () => [],
  rejoin: async () => ({ outcome: "unknown_code" }),
});
const member = (userId: string): LeagueMember => ({
  userId,
  pseudo: userId.toUpperCase(),
  bib: { number: 7, color: "blue" },
});

describe("getGeneralRanking", () => {
  it("tells how many places each player won or lost since yesterday", async () => {
    // given Ana ahead after the 23rd, Bob scoring on the evening of the 24th
    const lines = [
      line("ana", 10),
      line("bob", 5),
      line("bob", 9, false, "e2", "2026-11-24T19:00:00.000Z"),
    ];
    // when the ranking is read on the 24th
    const result = await getGeneralRanking({ ranking: ranking(lines) }).execute({
      competitionSlugs: ["c"],
      today: "2026-11-24",
    });
    // then Bob went up one place and Ana down one
    expect(result.map((r) => [r.userId, r.change])).toEqual([
      ["bob", 1],
      ["ana", -1],
    ]);
  });

  it("shows no move without a competition day", async () => {
    const result = await getGeneralRanking({
      ranking: ranking([line("ana", 10), line("bob", 9, false, "e2", "2026-11-24T19:00:00.000Z")]),
    }).execute({ competitionSlugs: ["c"] });

    expect(result.map((r) => r.change)).toEqual([null, null]);
  });

  it("ranks all the players of the competition on their total", async () => {
    const result = await getGeneralRanking({
      ranking: ranking([line("ana", 12, true), line("bob", 20), line("ana", 10)]),
    }).execute({ competitionSlugs: ["c"] });

    expect(result.map((p) => [p.rank, p.pseudo, p.points])).toEqual([
      [1, "ANA", 22],
      [2, "BOB", 20],
    ]);
  });
});

describe("getGeneralRanking over several competitions", () => {
  it("adds up the points of every competition given", async () => {
    const result = await getGeneralRanking({
      ranking: ranking([], { a: [line("ana", 12), line("bob", 5)], b: [line("bob", 9)] }),
    }).execute({ competitionSlugs: ["a", "b"] });

    expect(result.map((p) => [p.rank, p.pseudo, p.points])).toEqual([
      [1, "BOB", 14],
      [2, "ANA", 12],
    ]);
  });

  it("reads the competitions in small batches, never all of them at once (#691)", async () => {
    // given twenty competitions, one point for Ana in each, counting the reads in flight
    let inFlight = 0;
    let most = 0;
    const slugs = Array.from({ length: 20 }, (_, i) => `c${i}`);
    const counting: RankingRepository = {
      competitionLines: async () => {
        inFlight += 1;
        most = Math.max(most, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 1));
        inFlight -= 1;
        return [line("ana", 1)];
      },
    };
    // when the general ranking is read
    const result = await getGeneralRanking({ ranking: counting }).execute({
      competitionSlugs: slugs,
    });
    // then a few reads at most ran together, and every competition still counts
    expect(most).toBeLessThanOrEqual(4);
    expect(result.map((p) => [p.pseudo, p.points])).toEqual([["ANA", 20]]);
  });
});

describe("rank movement since the last finished competition (#661)", () => {
  it("compares the general ranking with the one before the last finished competition", async () => {
    // given Ana ahead after the first competition, Bob scoring more in the last one, Cid new
    const byCompetition = {
      first: [line("ana", 10), line("bob", 4)],
      last: [line("bob", 12), line("cid", 1)],
    };

    // when the general ranking compares with the first competition only
    const rows = await getGeneralRanking({ ranking: ranking([], byCompetition) }).execute({
      competitionSlugs: ["first", "last"],
      previousSlugs: ["first"],
      today: "2026-11-24",
    });

    // then Bob won a place, Ana lost one and Cid, new, has no arrow
    expect(rows.map((r) => [r.userId, r.change])).toEqual([
      ["bob", 1],
      ["ana", -1],
      ["cid", null],
    ]);
  });

  it("shows no arrow when there is no previous ranking", async () => {
    const rows = await getGeneralRanking({ ranking: ranking([line("ana", 3)]) }).execute({
      competitionSlugs: ["only"],
      previousSlugs: null,
      today: "2026-11-24",
    });

    expect(rows[0]!.change).toBeNull();
  });

  it("moves a league member without points down when the others scored in the last competition", async () => {
    const byCompetition = { first: [line("ana", 2)], last: [line("bob", 5)] };

    const rows = await getLeagueRanking({
      ranking: ranking([], byCompetition),
      leagues: leagues([member("ana"), member("bob"), member("zoe")]),
    }).execute({
      leagueId: "l1",
      competitionSlugs: ["first", "last"],
      previousSlugs: ["first"],
    });

    expect(rows.map((r) => [r.userId, r.change])).toEqual([
      ["bob", 1],
      ["ana", -1],
      ["zoe", -1],
    ]);
  });
});

describe("getMyLeaguePlaces", () => {
  it("tells my place in each league, reading each competition once", async () => {
    // given two leagues sharing a competition, and me behind Ana in the first only
    const reads: string[] = [];
    const byCompetition = { a: [line("ana", 9), line("me", 5)], b: [line("me", 7)] };
    const repository: RankingRepository = {
      competitionLines: async (slug) => {
        reads.push(slug);
        return byCompetition[slug as "a" | "b"];
      },
    };
    // when the places are read
    const places = await getMyLeaguePlaces({
      ranking: repository,
      leagues: leagues([member("ana"), member("me")]),
    }).execute({
      userId: "me",
      leagues: [
        { id: "l1", competitionSlugs: ["a"] },
        { id: "l2", competitionSlugs: ["a", "b"] },
      ],
    });
    // then each place comes from its own competitions, and each competition was read once
    expect(places).toEqual({ l1: 2, l2: 1 });
    expect(reads.sort()).toEqual(["a", "b"]);
  });

  it("leaves out a league that cannot be read", async () => {
    const places = await getMyLeaguePlaces({
      ranking: ranking([line("me", 1)]),
      leagues: leagues(null),
    }).execute({ userId: "me", leagues: [{ id: "l1", competitionSlugs: ["a"] }] });
    expect(places).toEqual({});
  });
});

describe("getMyLeagueEvenings (#1450)", () => {
  it("tells, for each of my leagues, who passed me over the last evening, reading each competition once", async () => {
    // given Ana ahead of me before the evening of the 24th, Bob passing me that evening
    const reads: string[] = [];
    const byCompetition = {
      a: [
        line("ana", 9, false, "e1"),
        line("me", 5, false, "e1"),
        line("bob", 8, false, "e2", "2026-11-24T19:00:00.000Z"),
      ],
      b: [line("me", 7, false, "e3")],
    };
    const repository: RankingRepository = {
      competitionLines: async (slug) => {
        reads.push(slug);
        return byCompetition[slug as "a" | "b"];
      },
    };
    // when my evenings are read on the 25th
    const evenings = await getMyLeagueEvenings({
      ranking: repository,
      leagues: leagues([member("ana"), member("bob"), member("me")]),
    }).execute({
      userId: "me",
      today: "2026-11-25",
      leagues: [
        { id: "l1", competitionSlugs: ["a"] },
        { id: "l2", competitionSlugs: ["a", "b"] },
      ],
    });
    // then each league tells its own evening, and each competition was read once
    expect(evenings.l1).toMatchObject({
      day: "2026-11-24",
      rank: 3,
      points: 5,
      players: 3,
      rankBefore: 2,
      passedBy: [{ pseudo: "BOB", rank: 2 }],
      above: [
        { pseudo: "ANA", rank: 1, points: 9 },
        { pseudo: "BOB", rank: 2, points: 8 },
      ],
      gap: 3,
    });
    expect(evenings.l2).toMatchObject({ rank: 1, points: 12, rankBefore: 1, passedBy: [] });
    expect(reads.sort()).toEqual(["a", "b"]);
  });

  it("leaves out a league I am not a member of", async () => {
    const evenings = await getMyLeagueEvenings({
      ranking: ranking([line("me", 1)]),
      leagues: leagues(null),
    }).execute({
      userId: "me",
      today: "2026-11-25",
      leagues: [{ id: "l1", competitionSlugs: ["a"] }],
    });
    expect(evenings).toEqual({});
  });
});

describe("getTonightRanking", () => {
  it("ranks the players on the points of tonight's events only, the night before 6 am included", async () => {
    // given Ana far ahead yesterday, Bob and Cid scoring tonight (Cid after midnight in Paris)
    const lines = [
      line("ana", 40, false, "e1", "2026-11-23T19:00:00.000Z"),
      line("bob", 5, false, "e2", "2026-11-24T19:00:00.000Z"),
      line("cid", 8, false, "e3", "2026-11-25T04:15:00.000Z"),
      line("bob", 3, false, "e3", "2026-11-25T04:15:00.000Z"),
    ];
    // when « Ce soir » is read on the 24th
    const result = await getTonightRanking({ ranking: ranking(lines) }).execute({
      competitionSlugs: ["c"],
      today: "2026-11-24",
      finalsToday: true,
    });
    // then only tonight's points count; new in the general ranking, neither moves
    expect(result.day).toBe("2026-11-24");
    expect(result.rows.map((r) => [r.rank, r.userId, r.points, r.change])).toEqual([
      [1, "bob", 8, null],
      [1, "cid", 8, null],
    ]);
  });

  it("tells the places each player won over the evening in the general ranking", async () => {
    // given Ana 1st and Bob 2nd yesterday, Bob scoring more than Ana tonight
    const lines = [
      line("ana", 10, false, "e1", "2026-11-23T19:00:00.000Z"),
      line("bob", 6, false, "e1", "2026-11-23T19:00:00.000Z"),
      line("ana", 1, false, "e2", "2026-11-24T19:00:00.000Z"),
      line("bob", 9, false, "e2", "2026-11-24T19:00:00.000Z"),
    ];
    // when « Ce soir » is read
    const { rows } = await getTonightRanking({ ranking: ranking(lines) }).execute({
      competitionSlugs: ["c"],
      today: "2026-11-24",
    });
    // then Bob, first tonight, won a place in the general ranking, and Ana lost one
    expect(rows.map((r) => [r.userId, r.points, r.change])).toEqual([
      ["bob", 9, 1],
      ["ana", 1, -1],
    ]);
  });

  it("counts in a league only the predictions added to it, with its jokers", async () => {
    // given Ana's 12 with the Double played in the league, Bob's 15 not added to the league,
    // and Cid, who is not a member
    const lines = [
      {
        ...line("ana", 12, true, "e2", "2026-11-24T19:00:00.000Z"),
        jokers: { double: 24, all_or_nothing: 36, safety_net: 12, spy: 12, outsider: 12 },
      },
      line("bob", 15, false, "e2", "2026-11-24T19:00:00.000Z"),
      line("bob", 3, false, "e3", "2026-11-24T20:00:00.000Z"),
      line("cid", 30, false, "e2", "2026-11-24T19:00:00.000Z"),
    ];
    // when the league's « Ce soir » is read
    const { rows } = await getTonightRanking({
      ranking: ranking(lines),
      leagues: leagues([
        { ...member("ana"), countedEvents: ["e2"] },
        { ...member("bob"), countedEvents: ["e3"] },
      ]),
      jokers: { plays: async () => [{ userId: "ana", eventId: "e2", joker: "double" as const }] },
    }).execute({
      competitionSlugs: ["c"],
      today: "2026-11-24",
      league: { leagueId: "l1" },
    });
    // then Ana leads with her joker, Bob counts his added prediction only, Cid is not there
    expect(rows.map((r) => [r.rank, r.userId, r.points])).toEqual([
      [1, "ana", 24],
      [2, "bob", 3],
    ]);
  });

  it("moves the members in the league ranking, a member without points included", async () => {
    // given Ana ahead in the league yesterday, Bob passing her tonight, Zoe without points
    const lines = [
      line("ana", 4, false, "e1", "2026-11-23T19:00:00.000Z"),
      line("bob", 9, false, "e2", "2026-11-24T19:00:00.000Z"),
    ];
    // when the league's « Ce soir » is read
    const { rows } = await getTonightRanking({
      ranking: ranking(lines),
      leagues: leagues([member("ana"), member("bob"), member("zoe")]),
    }).execute({ competitionSlugs: ["c"], today: "2026-11-24", league: { leagueId: "l1" } });
    // then Bob, 2nd with Zoe at 0 yesterday, is 1st of the league: one place won
    expect(rows.map((r) => [r.userId, r.change])).toEqual([["bob", 1]]);
  });

  it("refuses a league the player cannot see", async () => {
    const tonight = getTonightRanking({ ranking: ranking([]), leagues: leagues(null) }).execute({
      competitionSlugs: ["c"],
      today: "2026-11-24",
      league: { leagueId: "l1" },
    });

    await expect(tonight).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
  });

  it("shows the last evening with points on a day without finals", async () => {
    // given points on the evening of Saturday 21 Nov, nothing scheduled on Monday 23
    const lines = [
      line("ana", 40, false, "e1", "2026-11-20T19:00:00.000Z"),
      line("bob", 5, false, "e2", "2026-11-21T19:00:00.000Z"),
    ];
    // when « Ce soir » is read on the 23rd
    const result = await getTonightRanking({ ranking: ranking(lines) }).execute({
      competitionSlugs: ["c"],
      today: "2026-11-23",
    });
    // then the evening of the 21st is shown
    expect(result.day).toBe("2026-11-21");
    expect(result.rows.map((r) => [r.userId, r.points])).toEqual([["bob", 5]]);
  });

  it("stays on today, empty, while tonight's finals wait for their results", async () => {
    const result = await getTonightRanking({ ranking: ranking([line("ana", 40)]) }).execute({
      competitionSlugs: ["c"],
      today: "2026-11-30",
      finalsToday: true,
    });

    expect(result).toEqual({ day: "2026-11-30", rows: [] });
  });

  it("is empty on today before any evening with points", async () => {
    const result = await getTonightRanking({ ranking: ranking([]) }).execute({
      competitionSlugs: ["c"],
      today: "2026-11-30",
    });

    expect(result).toEqual({ day: "2026-11-30", rows: [] });
  });
});

describe("getLeagueRanking", () => {
  it("moves a member without points down when another member scores today", async () => {
    const result = await getLeagueRanking({
      ranking: ranking([
        line("ana", 2, false, "e1", "2026-11-23T19:00:00.000Z"),
        line("bob", 7, false, "e2", "2026-11-24T19:00:00.000Z"),
      ]),
      leagues: leagues([member("ana"), member("bob"), member("zoe")]),
    }).execute({ leagueId: "l1", competitionSlugs: ["c"], today: "2026-11-24" });

    expect(result.map((r) => [r.userId, r.rank, r.change])).toEqual([
      ["bob", 1, 1],
      ["ana", 2, -1],
      ["zoe", 3, -1],
    ]);
  });

  it("ranks only the members, including a member without points", async () => {
    const result = await getLeagueRanking({
      ranking: ranking([line("ana", 12), line("stranger", 50)]),
      leagues: leagues([member("ana"), member("bob")]),
    }).execute({ leagueId: "l1", competitionSlugs: ["c"] });

    expect(result.map((p) => [p.rank, p.pseudo, p.points])).toEqual([
      [1, "ANA", 12],
      [2, "BOB", 0],
    ]);
  });

  it("counts the points of the joker a member played in the league, never in the general ranking", async () => {
    // Given Ana's perfect podium (12) with the Double played in the league, Bob's 15 without joker
    const lines = [
      {
        ...line("ana", 12, true, "e1"),
        jokers: { double: 24, all_or_nothing: 36, safety_net: 12, spy: 12, outsider: 12 },
      },
      line("bob", 15, false, "e1"),
    ];
    const jokers = {
      plays: async () => [{ userId: "ana", eventId: "e1", joker: "double" as const }],
    };

    // When the league and the general rankings are read
    const league = await getLeagueRanking({
      ranking: ranking(lines),
      leagues: leagues([member("ana"), member("bob")]),
      jokers,
    }).execute({ leagueId: "l1", competitionSlugs: ["c"] });
    const general = await getGeneralRanking({ ranking: ranking(lines) }).execute({
      competitionSlugs: ["c"],
    });

    // Then Ana leads the league with 24, and stays behind Bob in the general ranking with 12
    expect(league.map((r) => [r.userId, r.points])).toEqual([
      ["ana", 24],
      ["bob", 15],
    ]);
    expect(general.map((r) => [r.userId, r.points])).toEqual([
      ["bob", 15],
      ["ana", 12],
    ]);
  });

  it("halves the points of a member sabotaged, and gives the mirror the leader's points + 5, in the league only", async () => {
    // Given Ana leading after e1, then on e2 Ana 21, Bob 42, Cid 7; Ana sabotages Bob and Cid plays
    // the mirror on e2
    const e2 = "2026-11-24T19:00:00.000Z";
    const lines = [
      line("ana", 30, false, "e1"),
      line("bob", 20, false, "e1"),
      line("cid", 0, false, "e1"),
      line("ana", 21, false, "e2", e2),
      line("bob", 42, false, "e2", e2),
      line("cid", 7, false, "e2", e2),
    ];
    const jokers = {
      plays: async () => [
        { userId: "ana", eventId: "e2", joker: "sabotage" as const, target: "bob" },
        { userId: "cid", eventId: "e2", joker: "mirror" as const },
      ],
    };

    // When the league and the general rankings are read
    const league = await getLeagueRanking({
      ranking: ranking(lines),
      leagues: leagues([member("ana"), member("bob"), member("cid")]),
      jokers,
    }).execute({ leagueId: "l1", competitionSlugs: ["c"] });
    const general = await getGeneralRanking({ ranking: ranking(lines) }).execute({
      competitionSlugs: ["c"],
    });

    // Then Bob counts 21 on e2 in the league, Cid 21 + 5; the general ranking is unchanged
    expect(league.map((r) => [r.userId, r.points])).toEqual([
      ["ana", 51],
      ["bob", 41],
      ["cid", 26],
    ]);
    expect(general.map((r) => [r.userId, r.points])).toEqual([
      ["bob", 62],
      ["ana", 51],
      ["cid", 7],
    ]);
  });

  it("adds up the points of all the league's competitions", async () => {
    const result = await getLeagueRanking({
      ranking: ranking([], {
        a: [line("ana", 12, false, "a1"), line("bob", 5, false, "a1")],
        b: [line("bob", 10, false, "b1", "2026-12-01T19:00:00.000Z")],
      }),
      leagues: leagues([member("ana"), member("bob")]),
    }).execute({ leagueId: "l1", competitionSlugs: ["a", "b"] });

    expect(result.map((p) => [p.rank, p.pseudo, p.points])).toEqual([
      [1, "BOB", 15],
      [2, "ANA", 12],
    ]);
  });

  it("gives two members the same ranking", async () => {
    const lines = [line("ana", 12), line("bob", 12, true)];
    const members = [member("ana"), member("bob")];
    const seenByAna = await getLeagueRanking({
      ranking: ranking(lines),
      leagues: leagues(members),
    }).execute({
      leagueId: "l1",
      competitionSlugs: ["c"],
    });
    const seenByBob = await getLeagueRanking({
      ranking: ranking([...lines].reverse()),
      leagues: leagues([...members].reverse()),
    }).execute({ leagueId: "l1", competitionSlugs: ["c"] });

    expect(seenByBob).toEqual(seenByAna);
  });

  it("refuses a player who is not a member with LEAGUE_NOT_FOUND", async () => {
    await expect(
      getLeagueRanking({ ranking: ranking([]), leagues: leagues(null) }).execute({
        leagueId: "l1",
        competitionSlugs: ["c"],
      }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
  });
});

describe("a league counts only the predictions made as a member (#376)", () => {
  const at = (iso: string, l: RankingLine): RankingLine => ({ ...l, eventLockAt: iso });

  it("leaves out an event locked before the player joined", async () => {
    // given Ana in the league since the start, Bob who joined on 10 Nov
    const members = [
      { ...member("ana"), joinedAt: "2026-11-01T00:00:00.000Z" },
      { ...member("bob"), joinedAt: "2026-11-10T00:00:00.000Z" },
    ];
    // when both scored on an event locked on 5 Nov and on one locked on 12 Nov
    const lines = [
      at("2026-11-05T18:00:00.000Z", line("ana", 10)),
      at("2026-11-05T18:00:00.000Z", line("bob", 12)),
      at("2026-11-12T18:00:00.000Z", line("ana", 3)),
      at("2026-11-12T18:00:00.000Z", line("bob", 4)),
    ];
    const result = await getLeagueRanking({
      ranking: ranking(lines),
      leagues: leagues(members),
    }).execute({ leagueId: "l", competitionSlugs: ["c"] });
    // then Bob's 12 points from before he joined do not count in this league
    expect(result.map((r) => [r.pseudo, r.points])).toEqual([
      ["ANA", 13],
      ["BOB", 4],
    ]);
  });

  it("keeps a member who left at their place, with the points won before they left (#1202)", async () => {
    // given Bob, who left the league on 10 Nov, and Cleo, removed by the creator on 10 Nov
    const members = [
      { ...member("ana"), joinedAt: "2026-11-01T00:00:00.000Z" },
      {
        ...member("bob"),
        joinedAt: "2026-11-01T00:00:00.000Z",
        leftAt: "2026-11-10T00:00:00.000Z",
      },
      {
        ...member("cleo"),
        joinedAt: "2026-11-01T00:00:00.000Z",
        leftAt: "2026-11-10T00:00:00.000Z",
        removed: true,
      },
    ];
    // when they all scored on an event locked on 5 Nov and on one locked on 12 Nov
    const lines = ["ana", "bob", "cleo"].flatMap((id) => [
      at("2026-11-05T18:00:00.000Z", line(id, 10)),
      at("2026-11-12T18:00:00.000Z", line(id, 5)),
    ]);
    const result = await getLeagueRanking({
      ranking: ranking(lines),
      leagues: leagues(members),
    }).execute({ leagueId: "l", competitionSlugs: ["c"] });
    // then Bob and Cleo keep the 10 points from before and say why they no longer score
    expect(result.map((r) => [r.pseudo, r.points, r.departure])).toEqual([
      ["ANA", 15, undefined],
      ["BOB", 10, "left"],
      ["CLEO", 10, "removed"],
    ]);
  });

  it("leaves out the events locked while a member who came back was away (#1202)", async () => {
    // given Bob away from 6 to 11 Nov
    const members = [
      {
        ...member("bob"),
        joinedAt: "2026-11-01T00:00:00.000Z",
        absences: [{ leftAt: "2026-11-06T00:00:00.000Z", backAt: "2026-11-11T00:00:00.000Z" }],
      },
    ];
    const lines = [
      at("2026-11-05T18:00:00.000Z", line("bob", 10)),
      at("2026-11-08T18:00:00.000Z", line("bob", 7)),
      at("2026-11-12T18:00:00.000Z", line("bob", 5)),
    ];
    const result = await getLeagueRanking({
      ranking: ranking(lines),
      leagues: leagues(members),
    }).execute({ leagueId: "l", competitionSlugs: ["c"] });
    // then the 7 points of his absence do not count
    expect(result.map((r) => [r.pseudo, r.points])).toEqual([["BOB", 15]]);
  });

  it("gives the same ranking whatever the order of the score lines", async () => {
    const members = [
      { ...member("ana"), joinedAt: "2026-11-01T00:00:00.000Z" },
      { ...member("bob"), joinedAt: "2026-11-10T00:00:00.000Z" },
    ];
    const lines = [
      at("2026-11-05T18:00:00.000Z", line("bob", 12)),
      at("2026-11-12T18:00:00.000Z", line("ana", 3)),
      at("2026-11-12T18:00:00.000Z", line("bob", 4)),
      at("2026-11-13T18:00:00.000Z", line("ana", 7)),
    ];
    const rank = (ls: RankingLine[]) =>
      getLeagueRanking({ ranking: ranking(ls), leagues: leagues(members) })
        .execute({ leagueId: "l", competitionSlugs: ["c"] })
        .then((rows) => rows.map((r) => [r.userId, r.points, r.rank]));
    const expected = await rank(lines);
    await fc.assert(
      fc.asyncProperty(
        fc.shuffledSubarray(lines, { minLength: lines.length }),
        async (shuffled) => {
          expect(await rank(shuffled)).toEqual(expected);
        },
      ),
    );
  });
});

describe("a league counts only the predictions its players added to it (#1068)", () => {
  it("counts a prediction in the league it was added to and not in the other one", async () => {
    // given Ana's 100 m and 200 m, the 100 m added to « Amis » only, Bob's 100 m added to both
    const lines = [
      line("ana", 10, false, "100m"),
      line("ana", 4, false, "200m"),
      line("bob", 6, false, "100m"),
    ];
    const amis = [
      { ...member("ana"), countedEvents: ["100m"] },
      { ...member("bob"), countedEvents: ["100m"] },
    ];
    const club = [
      { ...member("ana"), countedEvents: [] },
      { ...member("bob"), countedEvents: ["100m"] },
    ];
    const rows = (members: LeagueMember[]) =>
      getLeagueRanking({ ranking: ranking(lines), leagues: leagues(members) })
        .execute({ leagueId: "l", competitionSlugs: ["c"] })
        .then((result) => result.map((r) => [r.pseudo, r.points]));
    // when each league ranking is read
    // then Ana's 100 m counts in « Amis » only, her 200 m nowhere, Bob's 100 m in both
    expect(await rows(amis)).toEqual([
      ["ANA", 10],
      ["BOB", 6],
    ]);
    expect(await rows(club)).toEqual([
      ["BOB", 6],
      ["ANA", 0],
    ]);
  });

  it("still counts every prediction in the general ranking", async () => {
    const lines = [line("ana", 10, false, "100m"), line("ana", 4, false, "200m")];
    const result = await getGeneralRanking({ ranking: ranking(lines) }).execute({
      competitionSlugs: ["c"],
    });
    expect(result.map((r) => [r.pseudo, r.points])).toEqual([["ANA", 14]]);
  });

  it("never gives a league more points than the general ranking", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.record({ event: fc.constantFrom("a", "b", "c"), points: fc.nat(28) }), {
          maxLength: 6,
        }),
        fc.subarray(["a", "b", "c"]),
        async (scored, added) => {
          const lines = scored.map((s) => line("ana", s.points, false, s.event));
          const general = await getGeneralRanking({ ranking: ranking(lines) }).execute({
            competitionSlugs: ["c"],
          });
          const league = await getLeagueRanking({
            ranking: ranking(lines),
            leagues: leagues([{ ...member("ana"), countedEvents: added }]),
          }).execute({ leagueId: "l", competitionSlugs: ["c"] });
          expect(league[0]!.points).toBeLessThanOrEqual(general[0]?.points ?? 0);
        },
      ),
    );
  });
});

describe("a league counts only the events locked after its competition entered it (#614)", () => {
  const at = (iso: string, l: RankingLine): RankingLine => ({ ...l, eventLockAt: iso });

  it("leaves out an event already played when the competition entered, counts a coming one", async () => {
    // given a league created at 18:00 on a competition under way, and one counted from the start
    const members = [{ ...member("ana"), joinedAt: "2026-11-01T00:00:00.000Z" }];
    const byCompetition = {
      euro: [
        at("2026-11-13T16:59:00.000Z", line("ana", 10, false, "played")),
        at("2026-11-13T17:01:00.000Z", line("ana", 3, false, "coming")),
      ],
      old: [at("2026-11-02T18:00:00.000Z", line("ana", 5, false, "before"))],
    };
    // when the league ranking is read
    const result = await getLeagueRanking({
      ranking: ranking([], byCompetition),
      leagues: leagues(members),
    }).execute({
      leagueId: "l",
      competitionSlugs: ["euro", "old"],
      competitionAddedAt: { euro: "2026-11-13T17:00:00.000Z" },
    });
    // then only the event locked after 18:00 counts for « euro », every event for « old »
    expect(result.map((r) => [r.pseudo, r.points])).toEqual([["ANA", 8]]);
  });
});

describe("getClubRanking", () => {
  const inClub = (userId: string, points: number, clubId: string | null): RankingLine => ({
    ...line(userId, points),
    ...(clubId ? { clubId, club: `Club ${clubId}` } : {}),
  });

  it("adds up each player's points over the competitions, then averages them per club", async () => {
    const result = await getClubRanking({
      ranking: ranking([], {
        c1: [inClub("a", 10, "x"), inClub("b", 4, "x"), inClub("c", 1, "x"), inClub("d", 9, null)],
        c2: [inClub("a", 5, "x"), inClub("e", 50, "y")],
      }),
    }).execute({ competitionSlugs: ["c1", "c2"] });

    // Club x: (15 + 4 + 1) / 3; club y has a single player and is not ranked.
    expect(result.map((c) => [c.clubId, c.name, c.players, c.average, c.rank])).toEqual([
      ["x", "Club x", 3, 6.7, 1],
    ]);
    // Its players, best first, with their points (#1132).
    expect(result[0]!.members.map((m) => [m.pseudo, m.points])).toEqual([
      ["A", 15],
      ["B", 4],
      ["C", 1],
    ]);
  });
});

describe("standingIn (#552)", () => {
  it("gives the player's place and movement in a league ranking", async () => {
    const rows = await getLeagueRanking({
      ranking: ranking([
        line("ana", 10),
        line("bob", 5),
        line("bob", 9, false, "e2", "2026-11-24T19:00:00.000Z"),
      ]),
      leagues: leagues([member("ana"), member("bob")]),
    }).execute({ leagueId: "l1", competitionSlugs: ["c1"], today: "2026-11-24" });
    // Bob was 2nd yesterday, 1st after tonight's event.
    expect(standingIn(rows, "bob")).toEqual({ rank: 1, change: 1, points: 14 });
    expect(standingIn(rows, "ana")).toEqual({ rank: 2, change: -1, points: 10 });
  });

  it("gives no place to a player without points yet, nor to a stranger", async () => {
    const rows = await getLeagueRanking({
      ranking: ranking([line("ana", 10)]),
      leagues: leagues([member("ana"), member("bob")]),
    }).execute({ leagueId: "l1", competitionSlugs: ["c1"] });
    expect(standingIn(rows, "bob")).toBeNull();
    expect(standingIn(rows, "zoe")).toBeNull();
  });
});

describe("a league limited to event families counts only their events (#613)", () => {
  const of = (
    family: RankingLine["eventFamily"],
    l: RankingLine,
    eventStartsAt = l.eventStartsAt,
  ): RankingLine => ({ ...l, eventFamily: family, eventStartsAt });

  it("counts the 100 m and not the javelin in a sprint league", async () => {
    // given Ana and Bob in a sprint league, both scoring on a 100 m and a javelin
    const lines = [
      of("sprint", line("ana", 4, false, "100m")),
      of("throws", line("ana", 9, false, "javelin")),
      of("sprint", line("bob", 6, false, "100m")),
      of("throws", line("bob", 1, false, "javelin")),
    ];
    // when the league ranking is computed
    const result = await getLeagueRanking({
      ranking: ranking(lines),
      leagues: leagues([member("ana"), member("bob")]),
    }).execute({
      leagueId: "l",
      competitionSlugs: ["c"],
      families: [{ family: "sprint", addedAt: null }],
    });
    // then only the 100 m counts
    expect(result.map((r) => [r.pseudo, r.points, r.rank])).toEqual([
      ["BOB", 6, 1],
      ["ANA", 4, 2],
    ]);
  });

  it("keeps the tie rule on the counted events only", async () => {
    // given equal sprint points, Ana with a perfect sprint podium, Bob with one on a javelin
    const lines = [
      of("sprint", line("ana", 5, true, "100m")),
      of("sprint", line("bob", 5, false, "100m")),
      of("throws", line("bob", 5, true, "javelin")),
    ];
    const result = await getLeagueRanking({
      ranking: ranking(lines),
      leagues: leagues([member("ana"), member("bob")]),
    }).execute({
      leagueId: "l",
      competitionSlugs: ["c"],
      families: [{ family: "sprint", addedAt: null }],
    });
    // then Ana is ahead: Bob's perfect javelin podium is out of the league
    expect(result.map((r) => [r.pseudo, r.points, r.rank])).toEqual([
      ["ANA", 5, 1],
      ["BOB", 5, 2],
    ]);
  });

  it("counts an added family only for the events not started when it was added", async () => {
    const lines = [
      of("throws", line("ana", 7, false, "shot"), "2026-11-12T18:00:00.000Z"),
      of("throws", line("ana", 3, false, "javelin"), "2026-11-14T18:00:00.000Z"),
    ];
    const result = await getLeagueRanking({
      ranking: ranking(lines),
      leagues: leagues([member("ana")]),
    }).execute({
      leagueId: "l",
      competitionSlugs: ["c"],
      families: [
        { family: "sprint", addedAt: null },
        { family: "throws", addedAt: "2026-11-13T12:00:00.000Z" },
      ],
    });
    expect(result.map((r) => [r.pseudo, r.points])).toEqual([["ANA", 3]]);
  });

  it("gives the same ranking as before for a league on all events", async () => {
    const lines = [
      of("sprint", line("ana", 4, false, "100m")),
      of("throws", line("bob", 9, false, "javelin")),
      line("ana", 2, false, "old"),
    ];
    const ports = { ranking: ranking(lines), leagues: leagues([member("ana"), member("bob")]) };
    const before = await getLeagueRanking(ports).execute({
      leagueId: "l",
      competitionSlugs: ["c"],
    });
    const allEvents = await getLeagueRanking(ports).execute({
      leagueId: "l",
      competitionSlugs: ["c"],
      families: [],
    });
    expect(allEvents).toEqual(before);
    expect(before.map((r) => [r.pseudo, r.points])).toEqual([
      ["BOB", 9],
      ["ANA", 6],
    ]);
  });
});

describe("getLeagueStanding (#1447)", () => {
  it("gives the league ranking and the points each final made me in the league, jokers counted", async () => {
    // given my Double on e1 in the league, a plain e2, and Bob's points
    const lines = [
      {
        ...line("ana", 12, true, "e1"),
        jokers: { double: 24, all_or_nothing: 36, safety_net: 12, spy: 12, outsider: 12 },
      },
      line("ana", 0, false, "e2", "2026-11-24T19:00:00.000Z"),
      line("bob", 15, false, "e1"),
    ];
    const jokers = {
      plays: async () => [{ userId: "ana", eventId: "e1", joker: "double" as const }],
    };
    // when the standing is read for Ana
    const standing = await getLeagueStanding({
      ranking: ranking(lines),
      leagues: leagues([member("ana"), member("bob")]),
      jokers,
    }).execute({ leagueId: "l1", competitionSlugs: ["c"], userId: "ana" });
    // then the rows are the league ranking and her points are per final, with the joker
    expect(standing.rows.map((r) => [r.userId, r.points])).toEqual([
      ["ana", 24],
      ["bob", 15],
    ]);
    expect(standing.mine).toEqual({ e1: 24, e2: 0 });
  });
});

describe("getMyEventStandings (#1453)", () => {
  it("tells my place on a final in each of my leagues counting it and among all, reading each competition once", async () => {
    // given Ana, Bob and me on the final e1, Ana in my first league only, Bob doubling there
    const reads: string[] = [];
    const repository: RankingRepository = {
      competitionLines: async (slug) => {
        reads.push(slug);
        return [
          line("ana", 30, true),
          line("me", 15),
          { ...line("bob", 12), jokers: { double: 24 } },
          line("me", 9, false, "e2"),
        ];
      },
    };
    const membersOf: Record<string, LeagueMember[]> = {
      l1: [member("ana"), member("me")],
      l2: [member("bob"), member("me")],
    };
    // when my standings are read
    const standings = await getMyEventStandings({
      ranking: repository,
      leagues: { ...leagues([]), members: async (id) => membersOf[id] ?? null },
      jokers: {
        plays: async (id) =>
          id === "l2"
            ? [{ userId: "bob", eventId: "e1", joker: "double" as const }]
            : [{ userId: "me", eventId: "e1", joker: "spy" as const }],
      },
    }).execute({
      userId: "me",
      eventId: "e1",
      competitionSlug: "c",
      leagues: [
        { id: "l1", competitionSlugs: ["c"] },
        { id: "l2", competitionSlugs: ["c"] },
        { id: "l3", competitionSlugs: ["other"] },
      ],
    });
    // then each league tells my place there, its jokers counted, and all the players theirs
    expect(standings.leagues.l1).toEqual({
      rank: 2,
      points: 15,
      count: 2,
      best: { pseudo: "ANA", points: 30 },
      mineBest: false,
    });
    expect(standings.leagues.l2).toMatchObject({ rank: 2, best: { pseudo: "BOB", points: 24 } });
    // a league not counting the competition is left out
    expect(standings.leagues.l3).toBeUndefined();
    expect(standings.all).toMatchObject({ rank: 2, count: 3 });
    expect(standings.scores).toEqual([
      { userId: "ana", points: 30, perfect: true },
      { userId: "me", points: 15, perfect: false },
      { userId: "bob", points: 12, perfect: false },
    ]);
    // and the joker I played on the final, league by league
    expect(standings.jokers).toEqual({ l1: "spy" });
    expect(reads).toEqual(["c"]);
  });

  it("leaves out a league where my prediction does not count", async () => {
    // given a league where I did not add my podium of e1
    const standings = await getMyEventStandings({
      ranking: ranking([line("ana", 30), line("me", 15)]),
      leagues: leagues([member("ana"), { ...member("me"), countedEvents: [] }]),
    }).execute({
      userId: "me",
      eventId: "e1",
      competitionSlug: "c",
      leagues: [{ id: "l1", competitionSlugs: ["c"] }],
    });
    // then the league has no line, all the players still do
    expect(standings.leagues).toEqual({});
    expect(standings.all).toMatchObject({ rank: 2, count: 2 });
  });
});
