import { describe, expect, it } from "vitest";

import {
  competitionGroups,
  defaultLeagueTab,
  leaguePronos,
  LEAGUE_TABS,
  leagueTabOf,
  nearestEvening,
  nowCompetitions,
  toPlayCount,
  type PronoEvent,
} from "./league-pronos";

const final = (
  id: string,
  startsAt: string,
  extra: Partial<PronoEvent> = {},
): PronoEvent & { name: string } => ({
  id,
  name: id,
  competitionSlug: "paris",
  startsAt,
  lockAt: startsAt,
  counts: true,
  winner: null,
  ...extra,
});
const now = new Date("2026-09-12T16:00:00Z");

describe("league tabs (#1447)", () => {
  it("opens on « Pronos » while a podium is left to do, else on « Classement »", () => {
    expect(defaultLeagueTab(2)).toBe("pronos");
    expect(defaultLeagueTab(0)).toBe("classement");
  });

  it("reads the tab from the URL, and falls back to the default for anything else", () => {
    expect(LEAGUE_TABS).toEqual(["classement", "pronos", "jokers"]);
    expect(leagueTabOf("jokers", 3)).toBe("jokers");
    expect(leagueTabOf(undefined, 3)).toBe("pronos");
    expect(leagueTabOf("<script>", 0)).toBe("classement");
  });
});

describe("leaguePronos (#1447)", () => {
  it("splits the finals that count into open, under way and finished", () => {
    // given an open final, one locked without result, one with its winner, one out of the league
    const open = final("open", "2026-09-12T18:00:00Z");
    const live = final("live", "2026-09-12T15:30:00Z");
    const done = final("done", "2026-09-11T18:00:00Z", { winner: "A" });
    const out = final("out", "2026-09-12T19:00:00Z", { counts: false });
    // when the tab sorts them
    const pronos = leaguePronos([done, out, live, open], { now, competitions: null });
    // then each lands in its section, the one out of the league nowhere
    expect(pronos).toEqual({ open: [open], live: [live], finished: [done] });
  });

  it("locks a final at its lock time itself, like the database", () => {
    const atLock = final("at-lock", "2026-09-12T16:10:00Z", { lockAt: now.toISOString() });
    expect(leaguePronos([atLock], { now, competitions: null }).live).toEqual([atLock]);
  });

  it("orders the open finals by lock, the finished ones newest first", () => {
    const late = final("late", "2026-09-12T20:00:00Z");
    const early = final("early", "2026-09-12T18:00:00Z");
    const old = final("old", "2026-09-10T18:00:00Z", { winner: "A" });
    const recent = final("recent", "2026-09-11T18:00:00Z", { winner: "B" });
    const pronos = leaguePronos([late, old, early, recent], { now, competitions: null });
    expect(pronos.open.map((e) => e.id)).toEqual(["early", "late"]);
    expect(pronos.finished.map((e) => e.id)).toEqual(["recent", "old"]);
  });

  it("keeps only the competitions chosen", () => {
    const paris = final("paris", "2026-09-12T18:00:00Z");
    const rome = final("rome", "2026-09-12T18:00:00Z", { competitionSlug: "rome" });
    expect(leaguePronos([paris, rome], { now, competitions: ["rome"] }).open).toEqual([rome]);
  });
});

describe("toPlayCount (#1447)", () => {
  it("counts the open finals of the league not predicted yet", () => {
    const events = [
      final("a", "2026-09-12T18:00:00Z"),
      final("b", "2026-09-12T19:00:00Z"),
      final("locked", "2026-09-12T15:00:00Z"),
      final("out", "2026-09-12T19:00:00Z", { counts: false }),
    ];
    expect(toPlayCount(events, new Set(["b"]), now)).toBe(1);
  });

  it("counts nothing in a closed league, whatever is still open", () => {
    const events = [final("a", "2026-09-12T18:00:00Z")];
    expect(toPlayCount(events, new Set(), now, true)).toBe(0);
  });
});

describe("nearestEvening (#1447)", () => {
  it("shows the evening closest to its lock first, five finals at most, the rest by competition", () => {
    // given seven finals tonight in Paris and two tomorrow in Rome
    const tonight = Array.from({ length: 7 }, (_, i) =>
      final(`p${i}`, `2026-09-12T17:${String(i * 5).padStart(2, "0")}:00Z`),
    );
    const tomorrow = [
      final("r1", "2026-09-13T18:00:00Z", { competitionSlug: "rome" }),
      final("r2", "2026-09-13T19:00:00Z", { competitionSlug: "rome" }),
    ];
    // when the tab lays them out
    const evening = nearestEvening([...tonight, ...tomorrow], 5);
    // then five of tonight come first, the others folded by competition
    expect(evening.first.map((e) => e.id)).toEqual(["p0", "p1", "p2", "p3", "p4"]);
    expect(evening.rest).toEqual([
      { competitionSlug: "paris", events: [tonight[5], tonight[6]] },
      { competitionSlug: "rome", events: tomorrow },
    ]);
  });

  it("has nothing to fold when every final fits", () => {
    const one = final("one", "2026-09-12T18:00:00Z");
    expect(nearestEvening([one], 5)).toEqual({ first: [one], rest: [] });
    expect(nearestEvening([], 5)).toEqual({ first: [], rest: [] });
  });
});

describe("competitions of a league (#1447)", () => {
  const competitions = [
    { slug: "past", startsOn: "2026-09-01", endsOn: "2026-09-03" },
    { slug: "now", startsOn: "2026-09-11", endsOn: "2026-09-13" },
    { slug: "later", startsOn: "2026-10-01", endsOn: "2026-10-02" },
    { slug: "soon", startsOn: "2026-09-20", endsOn: "2026-09-21" },
  ];

  it("groups them in progress, to come (soonest first) and finished (latest first)", () => {
    const groups = competitionGroups(competitions, "2026-09-12");
    expect(groups.current.map((c) => c.slug)).toEqual(["now"]);
    expect(groups.coming.map((c) => c.slug)).toEqual(["soon", "later"]);
    expect(groups.finished.map((c) => c.slug)).toEqual(["past"]);
  });

  it("plays « now » the competitions in progress, else every one not finished", () => {
    expect(nowCompetitions(competitions, "2026-09-12")).toEqual(["now"]);
    expect(nowCompetitions(competitions, "2026-09-15")).toEqual(["soon", "later"]);
    expect(nowCompetitions(competitions, "2026-12-01")).toEqual([]);
  });
});

it("puts a cancelled final with the finished ones, whatever its lock (#2302)", () => {
  const cancellation = { reason: "weather", note: null } as const;
  const events = [
    final("before-lock", "2026-09-12T18:00:00Z", { cancellation }),
    final("after-lock", "2026-09-12T15:00:00Z", { cancellation }),
  ];
  const pronos = leaguePronos(events, { now, competitions: null });
  expect(pronos.open).toEqual([]);
  expect(pronos.live).toEqual([]);
  expect(pronos.finished.map((e) => e.id)).toEqual(["before-lock", "after-lock"]);
  expect(toPlayCount(events, new Set(), now)).toBe(0);
});
