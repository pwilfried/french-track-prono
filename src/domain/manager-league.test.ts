import { describe, expect, it } from "vitest";

import fc from "fast-check";

import {
  automaticRounds,
  canLaunchMercato,
  firstRoundEnd,
  hasEnoughCompetitions,
  isManagerPlayerCount,
  MANAGER_PLAYER_CHOICES,
  mercatoCalendar,
  mercatoDeadline,
  mercatoStatus,
  mercatoRounds,
  newestArrival,
  playersAwaited,
  seasonAdvice,
  seasonCompetitions,
  seasonFormat,
  seasonStart,
  splitByStart,
} from "./manager-league";

describe("seasonFormat", () => {
  it.each([
    // The table of the issue (#2100): 9 matchdays.
    [4, 9, { players: 4, legs: 2, duelDays: 6, bonusDays: 3 }],
    [6, 9, { players: 6, legs: 1, duelDays: 5, bonusDays: 4 }],
    [8, 9, { players: 8, legs: 1, duelDays: 7, bonusDays: 2 }],
    [10, 9, { players: 10, legs: 1, duelDays: 9, bonusDays: 0 }],
  ])("plays %i players over %i competitions as the table of #2100", (players, days, format) => {
    expect(seasonFormat(players, days)).toEqual(format);
  });

  it.each([
    [4, 3, 1],
    [4, 5, 1],
    [4, 6, 2],
    [6, 5, 1],
    [6, 9, 1],
    [6, 10, 2],
    [8, 7, 1],
    [8, 13, 1],
    [8, 14, 2],
    [10, 9, 1],
    [10, 17, 1],
    [10, 18, 2],
  ])("around the thresholds, %i players over %i competitions play %i leg(s)", (n, j, legs) => {
    expect(seasonFormat(n, j)?.legs).toBe(legs);
  });

  it.each([
    [4, 2],
    [6, 4],
    [8, 6],
    [10, 8],
    [4, 0],
  ])("refuses %i players over %i competitions, fewer than N − 1", (players, days) => {
    expect(seasonFormat(players, days)).toBeNull();
  });

  it.each([3, 5, 12, 2])("refuses %i players, not a choice", (players) => {
    expect(seasonFormat(players, 30)).toBeNull();
  });

  it("plays a duel on every matchday it can, the rest as bonus", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...MANAGER_PLAYER_CHOICES),
        fc.integer({ min: 0, max: 60 }),
        (players, days) => {
          const format = seasonFormat(players, days);
          if (days < players - 1) {
            expect(format).toBeNull();
            return;
          }
          expect(format!.duelDays).toBe(format!.legs * (players - 1));
          expect(format!.duelDays + format!.bonusDays).toBe(days);
          expect(format!.legs === 2).toBe(days >= 2 * (players - 1));
        },
      ),
    );
  });
});

describe("isManagerPlayerCount", () => {
  it("accepts 4, 6, 8 or 10 players only", () => {
    expect(MANAGER_PLAYER_CHOICES.every(isManagerPlayerCount)).toBe(true);
    expect([0, 2, 5, 7, 12, 4.5].some(isManagerPlayerCount)).toBe(false);
  });
});

const league = { target: 4, members: 4, openedAt: null, startsAt: null };

describe("canLaunchMercato", () => {
  it("lets the creator launch once the players are all in", () => {
    expect(canLaunchMercato(league, true)).toBe(true);
  });

  it("does not let another participant launch", () => {
    expect(canLaunchMercato(league, false)).toBe(false);
  });

  it("waits while players are missing", () => {
    expect(canLaunchMercato({ ...league, members: 3 }, true)).toBe(false);
    expect(playersAwaited({ ...league, members: 3 })).toBe(1);
  });

  it("does not launch a mercato twice", () => {
    expect(canLaunchMercato({ ...league, openedAt: "2027-01-01T08:00:00Z" }, true)).toBe(false);
  });
});

const at = (iso: string) => ({ firstEventAt: iso });

describe("seasonCompetitions", () => {
  const end = "2027-03-01T18:00:00.000Z";

  it("counts a competition whose first event is at least 1 hour after the end of the mercato", () => {
    expect(seasonCompetitions([at("2027-03-01T19:00:00.000Z")], end)).toHaveLength(1);
  });

  it("does not count a competition that starts less than 1 hour after the mercato", () => {
    expect(seasonCompetitions([at("2027-03-01T18:59:00.000Z")], end)).toEqual([]);
    expect(seasonCompetitions([at("2027-02-28T18:00:00.000Z")], end)).toEqual([]);
  });

  it("keeps the counted competitions first one first", () => {
    const later = at("2027-05-01T18:00:00.000Z");
    const sooner = at("2027-04-01T18:00:00.000Z");
    expect(seasonCompetitions([later, at("2027-03-01T18:30:00.000Z"), sooner], end)).toEqual([
      sooner,
      later,
    ]);
  });
});

describe("splitByStart", () => {
  const at = (firstEventAt: string) => ({ firstEventAt });

  it("sets apart the competitions whose first event is no longer to come", () => {
    const past = at("2027-02-28T18:00:00.000Z");
    const justNow = at("2027-03-01T18:00:00.000Z");
    const soon = at("2027-03-01T18:00:01.000Z");
    expect(splitByStart([soon, justNow, past], "2027-03-01T18:00:00.000Z")).toEqual({
      started: [justNow, past],
      coming: [soon],
    });
  });
});

describe("seasonStart", () => {
  const end = "2027-03-01T18:00:00.000Z";
  const missed = { ...at("2027-03-01T18:30:00.000Z"), name: "missed" };
  const next = { ...at("2027-04-01T18:00:00.000Z"), name: "next" };

  it("names the first competition the mercato misses and the one the season starts with", () => {
    expect(seasonStart([next, missed], end)).toEqual({ missed, first: next });
  });

  it("misses nothing when the mercato ends in time", () => {
    expect(seasonStart([next], end)).toEqual({ missed: null, first: next });
  });

  it("has no first competition when the mercato misses them all", () => {
    expect(seasonStart([missed], end)).toEqual({ missed, first: null });
  });
});

describe("hasEnoughCompetitions", () => {
  it("lets 4 players launch with 3 competitions counted, not 2", () => {
    expect(hasEnoughCompetitions(4, 3)).toBe(true);
    expect(hasEnoughCompetitions(4, 2)).toBe(false);
  });

  it("asks 9 competitions of 10 players", () => {
    expect(hasEnoughCompetitions(10, 9)).toBe(true);
    expect(hasEnoughCompetitions(10, 8)).toBe(false);
  });
});

describe("firstRoundEnd", () => {
  it("ends after the first round of the league", () => {
    expect(
      firstRoundEnd("2027-01-01T08:00:00.000Z", { firstHours: 48, longRounds: 1, nextHours: 12 }),
    ).toBe("2027-01-03T08:00:00.000Z");
  });
});

describe("mercatoDeadline", () => {
  const rules = { firstHours: 48, longRounds: 1, nextHours: 12 };
  const start = "2027-01-01T08:00:00.000Z";
  const competition = (firstEventAt: string) => ({ firstEventAt });

  it("is 1 hour before the first event of the first competition of the season", () => {
    expect(
      mercatoDeadline(
        [competition("2027-01-20T18:00:00.000Z"), competition("2027-01-10T18:00:00.000Z")],
        start,
        rules,
      ),
    ).toBe("2027-01-10T17:00:00.000Z");
  });

  it("leaves out a competition the first round would miss", () => {
    expect(
      mercatoDeadline(
        [competition("2027-01-03T08:30:00.000Z"), competition("2027-01-03T09:00:00.000Z")],
        start,
        rules,
      ),
    ).toBe("2027-01-03T08:00:00.000Z");
  });

  it("has no deadline without a competition after the first round", () => {
    expect(mercatoDeadline([competition("2027-01-02T08:00:00.000Z")], start, rules)).toBeNull();
  });
});

describe("mercatoStatus", () => {
  // Rounds end on Jan 3 08:00, Jan 3 20:00, Jan 4 08:00, Jan 4 20:00…
  const rules = { firstHours: 48, longRounds: 1, nextHours: 12 };
  const mercato = {
    openedAt: "2027-01-01T08:00:00.000Z",
    closedAt: null,
    rounds: rules,
    deadline: "2027-01-05T02:00:00.000Z",
  };

  it("is waiting while the mercato has not opened", () => {
    expect(mercatoStatus({ ...mercato, openedAt: null, now: "2027-01-02T08:00:00.000Z" })).toEqual({
      phase: "waiting",
    });
  });

  it.each([
    ["2027-01-01T08:00:00.000Z", 1, "2027-01-03T08:00:00.000Z"],
    ["2027-01-03T07:59:59.000Z", 1, "2027-01-03T08:00:00.000Z"],
    ["2027-01-03T08:00:00.000Z", 2, "2027-01-03T20:00:00.000Z"],
    ["2027-01-04T08:00:00.000Z", 4, "2027-01-04T20:00:00.000Z"],
  ])("at %s is round %i until %s, past the 3 rounds once planned", (now, round, endsAt) => {
    expect(mercatoStatus({ ...mercato, now })).toEqual({ phase: "round", round, endsAt });
  });

  it("stops the last round at the deadline, even before its end", () => {
    expect(mercatoStatus({ ...mercato, now: "2027-01-04T21:00:00.000Z" })).toEqual({
      phase: "round",
      round: 5,
      endsAt: "2027-01-05T02:00:00.000Z",
    });
  });

  it("is over at the deadline, or once the mercato closed", () => {
    expect(mercatoStatus({ ...mercato, now: "2027-01-05T02:00:00.000Z" })).toEqual({
      phase: "over",
    });
    expect(
      mercatoStatus({
        ...mercato,
        closedAt: "2027-01-02T08:00:00.000Z",
        now: "2027-01-02T09:00:00.000Z",
      }),
    ).toEqual({ phase: "over" });
  });

  it("opens the next round at the early close of a round, for its planned length (#1084)", () => {
    // Round 1 closed on Jan 1 20:00, everyone done: round 2 lasts its 12 hours from there.
    const closed = ["2027-01-01T20:00:00.000Z"];
    expect(mercatoStatus({ ...mercato, closed, now: "2027-01-01T20:00:00.000Z" })).toEqual({
      phase: "round",
      round: 2,
      endsAt: "2027-01-02T08:00:00.000Z",
    });
    expect(mercatoStatus({ ...mercato, closed, now: "2027-01-02T08:00:00.000Z" })).toEqual({
      phase: "round",
      round: 3,
      endsAt: "2027-01-02T20:00:00.000Z",
    });
  });
});

describe("mercatoCalendar", () => {
  const rules = { firstHours: 48, longRounds: 1, nextHours: 12 };
  const mercato = {
    start: "2027-01-01T08:00:00.000Z",
    rounds: rules,
    open: true,
    over: false,
    deadline: "2027-01-05T02:00:00.000Z",
  };

  it("shows the first round only until the mercato opens", () => {
    expect(mercatoCalendar({ ...mercato, open: false, now: "2027-01-05T00:00:00.000Z" })).toEqual([
      { round: 1, hours: 48, endsAt: "2027-01-03T08:00:00.000Z", state: "upcoming" },
    ]);
  });

  it("lists the rounds passed, then the round under way", () => {
    expect(mercatoCalendar({ ...mercato, now: "2027-01-03T10:00:00.000Z" })).toEqual([
      { round: 1, hours: 48, endsAt: "2027-01-03T08:00:00.000Z", state: "past" },
      { round: 2, hours: 12, endsAt: "2027-01-03T20:00:00.000Z", state: "current" },
    ]);
  });

  it("shows the real end of a round closed early and moves the next one (#1084)", () => {
    const closed = ["2027-01-01T20:00:00.000Z"];
    expect(mercatoCalendar({ ...mercato, closed, now: "2027-01-01T21:00:00.000Z" })).toEqual([
      { round: 1, hours: 48, endsAt: "2027-01-01T20:00:00.000Z", state: "past" },
      { round: 2, hours: 12, endsAt: "2027-01-02T08:00:00.000Z", state: "current" },
    ]);
  });

  it("stops the round under way at the deadline", () => {
    expect(mercatoCalendar({ ...mercato, now: "2027-01-04T21:00:00.000Z" }).at(-1)).toEqual({
      round: 5,
      hours: 12,
      endsAt: "2027-01-05T02:00:00.000Z",
      state: "current",
    });
  });

  it("shows only the rounds played once the mercato is over", () => {
    const closed = ["2027-01-01T20:00:00.000Z", "2027-01-02T08:00:00.000Z"];
    expect(
      mercatoCalendar({ ...mercato, closed, over: true, now: "2027-01-03T00:00:00.000Z" }).map(
        (r) => [r.round, r.state],
      ),
    ).toEqual([
      [1, "past"],
      [2, "past"],
    ]);
  });
});

describe("mercatoRounds", () => {
  const frenchTrack = { firstHours: 24, longRounds: 1, nextHours: 24 };

  it("follows the French Track rules in automatic mode", () => {
    expect(mercatoRounds({ mode: "auto" }, frenchTrack)).toEqual(frenchTrack);
  });

  it("takes the creator's first and next durations in custom mode", () => {
    expect(mercatoRounds({ mode: "custom", firstHours: 48, nextHours: 12 }, frenchTrack)).toEqual({
      firstHours: 48,
      longRounds: 1,
      nextHours: 12,
    });
  });
});

describe("automaticRounds", () => {
  const league = { firstHours: 48, longRounds: 1, nextHours: 24 };
  const frenchTrack = { firstHours: 12, longRounds: 1, nextHours: 6 };

  it("are the ones an automatic league holds, even after the French Track rules changed", () => {
    expect(automaticRounds("auto", league, frenchTrack)).toEqual(league);
  });

  it("are the French Track ones in force for a league with custom rounds", () => {
    expect(automaticRounds("custom", league, frenchTrack)).toEqual(frenchTrack);
  });
});

describe("newestArrival", () => {
  it("is nobody while the creator is alone in the league", () => {
    expect(newestArrival(["creator"])).toBeNull();
  });

  it("is the participant who joined last", () => {
    expect(newestArrival(["creator", "first", "last"])).toBe("last");
  });
});

describe("seasonAdvice", () => {
  it.each([
    [6, 0, 5],
    [6, 4, 1],
    [10, 3, 6],
  ])("asks %i players for the competitions missing (%i chosen)", (players, days, missing) => {
    expect(seasonAdvice(players, days)).toEqual({ kind: "too-few", missing });
  });

  it.each([
    [6, 9, 1],
    [6, 5, 5],
    [10, 9, 9],
  ])("tells %i players over %i competitions how many more make a home-and-away", (n, j, more) => {
    expect(seasonAdvice(n, j)).toEqual({
      kind: "format",
      format: seasonFormat(n, j),
      toHomeAndAway: more,
    });
  });

  it("gives no advice once the home-and-away fits", () => {
    expect(seasonAdvice(4, 9)).toEqual({
      kind: "format",
      format: seasonFormat(4, 9),
      toHomeAndAway: null,
    });
  });
});
