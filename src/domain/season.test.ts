import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  competitionSeason,
  DEFAULT_CUTOVER,
  isCutover,
  seasonBounds,
  seasonName,
  seasonOf,
  seasonOver,
  seasonsToDraw,
  displayedSeason,
  rankingSeasons,
  scoredSeasons,
  seasonAsked,
  seasonChoice,
  playerOpeningSeason,
  seasonToSee,
  seasonState,
  ALL_SEASONS,
} from "./season";

const november = { month: 11, day: 1 };

describe("seasonOf", () => {
  it("puts 30 September in the season ending that summer", () => {
    expect(seasonOf("2026-09-30", DEFAULT_CUTOVER)).toBe(2026);
  });

  it("puts 1 October in the next season", () => {
    expect(seasonOf("2026-10-01", DEFAULT_CUTOVER)).toBe(2027);
  });

  it("keeps a December cross and a February indoor meeting in the same season", () => {
    expect(seasonOf("2026-12-13", DEFAULT_CUTOVER)).toBe(2027);
    expect(seasonOf("2027-02-21", DEFAULT_CUTOVER)).toBe(2027);
  });

  it("follows the cutover set in the back-office", () => {
    expect(seasonOf("2026-10-15", november)).toBe(2026);
    expect(seasonOf("2026-11-01", november)).toBe(2027);
  });
});

describe("competitionSeason", () => {
  it("gives a competition astride the cutover the season of its last day", () => {
    expect(competitionSeason({ endsOn: "2026-10-02" }, DEFAULT_CUTOVER)).toBe(2027);
    expect(competitionSeason({ endsOn: "2026-09-30" }, DEFAULT_CUTOVER)).toBe(2026);
  });
});

describe("seasonName", () => {
  it("names a season by its two years, the second one short", () => {
    expect(seasonName(2027)).toBe("2026-27");
    expect(seasonName(2026)).toBe("2025-26");
    expect(seasonName(2100)).toBe("2099-00");
  });
});

describe("seasonBounds", () => {
  it("runs from the cutover to the day before the next one", () => {
    expect(seasonBounds(2027, DEFAULT_CUTOVER)).toEqual({
      startsOn: "2026-10-01",
      endsOn: "2027-09-30",
    });
    expect(seasonBounds(2027, november)).toEqual({ startsOn: "2026-11-01", endsOn: "2027-10-31" });
  });

  it("holds every day of its season and only those", () => {
    const day = fc
      .date({ min: new Date("2000-01-01"), max: new Date("2099-12-31"), noInvalidDate: true })
      .map((d) => d.toISOString().slice(0, 10));
    fc.assert(
      fc.property(day, (d) => {
        const { startsOn, endsOn } = seasonBounds(seasonOf(d, DEFAULT_CUTOVER), DEFAULT_CUTOVER);
        return startsOn <= d && d <= endsOn;
      }),
    );
  });
});

describe("seasonOver and seasonsToDraw", () => {
  it("ends a season at its last day", () => {
    expect(seasonOver(2026, "2026-09-30", DEFAULT_CUTOVER)).toBe(false);
    expect(seasonOver(2026, "2026-10-01", DEFAULT_CUTOVER)).toBe(true);
  });

  it("draws the season just over during the first month of the next one", () => {
    expect(seasonsToDraw("2026-07-12", DEFAULT_CUTOVER)).toEqual([2026]);
    expect(seasonsToDraw("2026-10-01", DEFAULT_CUTOVER)).toEqual([2026, 2027]);
    expect(seasonsToDraw("2026-10-31", DEFAULT_CUTOVER)).toEqual([2026, 2027]);
    expect(seasonsToDraw("2026-11-01", DEFAULT_CUTOVER)).toEqual([2027]);
    expect(seasonsToDraw("2026-11-20", november)).toEqual([2026, 2027]);
    expect(seasonsToDraw("2026-12-01", november)).toEqual([2027]);
  });
});

describe("isCutover", () => {
  it("accepts a real day from July to December", () => {
    expect(isCutover({ month: 10, day: 1 })).toBe(true);
    expect(isCutover({ month: 11, day: 30 })).toBe(true);
    expect(isCutover({ month: 7, day: 31 })).toBe(true);
  });

  it("refuses a day that does not exist, or a cutover in the first half of the year", () => {
    expect(isCutover({ month: 9, day: 31 })).toBe(false);
    expect(isCutover({ month: 10, day: 0 })).toBe(false);
    expect(isCutover({ month: 3, day: 1 })).toBe(false);
    expect(isCutover({ month: 10.5, day: 1 })).toBe(false);
  });
});

describe("displayedSeason", () => {
  const competition = (endsOn: string, withResults: number) => ({ endsOn, withResults });
  const septemberMeeting = competition("2026-09-13", 4);

  it("shows the season just over while the new one has no result", () => {
    const list = [septemberMeeting, competition("2026-12-13", 0)];
    expect(displayedSeason(list, "2026-12-14", DEFAULT_CUTOVER)).toBe(2026);
  });

  it("moves to the new season at its first result", () => {
    const list = [septemberMeeting, competition("2026-12-13", 1)];
    expect(displayedSeason(list, "2026-12-14", DEFAULT_CUTOVER)).toBe(2027);
  });

  it("is the season of today when no competition has a result", () => {
    expect(displayedSeason([], "2026-12-14", DEFAULT_CUTOVER)).toBe(2027);
    expect(displayedSeason([competition("2026-09-13", 0)], "2026-09-20", DEFAULT_CUTOVER)).toBe(
      2026,
    );
  });

  it("ignores a result in a season after the one of today (a test competition far ahead)", () => {
    const list = [septemberMeeting, competition("2099-03-05", 1)];
    expect(displayedSeason(list, "2026-12-14", DEFAULT_CUTOVER)).toBe(2026);
  });
});

describe("scoredSeasons", () => {
  const competition = (endsOn: string, withResults: number) => ({ endsOn, withResults });

  it("lists each season with a result once, the newest first", () => {
    const list = [
      competition("2026-06-01", 2),
      competition("2026-11-23", 3),
      competition("2026-08-01", 1),
      competition("2027-03-01", 0),
    ];
    expect(scoredSeasons(list, DEFAULT_CUTOVER)).toEqual([2027, 2026]);
  });

  it("gives no season when no competition has a result", () => {
    expect(scoredSeasons([competition("2026-11-23", 0)], DEFAULT_CUTOVER)).toEqual([]);
  });
});

describe("rankingSeasons", () => {
  const competition = (endsOn: string, withResults: number) => ({ endsOn, withResults });

  it("offers every season with a result up to today's, the newest first", () => {
    const list = [
      competition("2025-06-01", 2),
      competition("2026-06-01", 2),
      competition("2099-03-05", 1),
    ];
    expect(rankingSeasons(list, "2026-12-14", DEFAULT_CUTOVER)).toEqual([2026, 2025]);
  });

  it("offers today's season alone when nothing has a result", () => {
    expect(rankingSeasons([], "2026-12-14", DEFAULT_CUTOVER)).toEqual([2027]);
  });

  it("starts with the season shown by default", () => {
    const list = [competition("2025-06-01", 2), competition("2026-11-23", 1)];
    expect(rankingSeasons(list, "2026-12-14", DEFAULT_CUTOVER)[0]).toBe(
      displayedSeason(list, "2026-12-14", DEFAULT_CUTOVER),
    );
  });
});

describe("seasonAsked", () => {
  it("keeps a season of the address that is offered", () => {
    expect(seasonAsked("2026", [2027, 2026])).toBe(2026);
  });

  it("ignores a season that is not offered, or not a year", () => {
    expect(seasonAsked("2031", [2027, 2026])).toBeNull();
    expect(seasonAsked(undefined, [2027])).toBeNull();
    expect(seasonAsked("", [2027])).toBeNull();
    expect(seasonAsked("2027abc", [2027])).toBeNull();
    expect(seasonAsked(" 2027", [2027])).toBeNull();
    expect(seasonAsked("-2027", [2027])).toBeNull();
    expect(seasonAsked("9".repeat(400), [2027])).toBeNull();
  });

  it("never returns a season that is not offered", () => {
    fc.assert(
      fc.property(fc.string(), fc.array(fc.integer({ min: 1900, max: 2200 })), (asked, offered) => {
        const season = seasonAsked(asked, offered);
        return season === null || offered.includes(season);
      }),
    );
  });
});

describe("seasonState", () => {
  it("tells the season under way, one over and one to come", () => {
    expect(seasonState(2027, "2026-12-14", DEFAULT_CUTOVER)).toBe("current");
    expect(seasonState(2026, "2026-12-14", DEFAULT_CUTOVER)).toBe("over");
    expect(seasonState(2028, "2026-12-14", DEFAULT_CUTOVER)).toBe("coming");
  });
});

describe("seasonChoice", () => {
  it("shows the newest season offered when the address names none", () => {
    expect(seasonChoice(undefined, [2027, 2026], { cumulative: true })).toEqual({
      season: 2027,
      asked: null,
      added: [2027],
    });
  });

  it("shows a season of the address, alone", () => {
    expect(seasonChoice("2026", [2027, 2026], { cumulative: true })).toEqual({
      season: 2026,
      asked: 2026,
      added: [2026],
    });
  });

  it("adds up every season offered for the total of all seasons", () => {
    expect(seasonChoice(ALL_SEASONS, [2027, 2026, 2025], { cumulative: true })).toEqual({
      season: 2027,
      asked: ALL_SEASONS,
      added: [2027, 2026, 2025],
    });
  });

  it("offers no total in a league, nor with one season", () => {
    expect(seasonChoice(ALL_SEASONS, [2027, 2026], { cumulative: false }).asked).toBeNull();
    expect(seasonChoice(ALL_SEASONS, [2027], { cumulative: true })).toEqual({
      season: 2027,
      asked: null,
      added: [2027],
    });
  });

  it("only ever adds up seasons offered", () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.string(), fc.constant(ALL_SEASONS)),
        fc.uniqueArray(fc.integer({ min: 1900, max: 2200 }), { minLength: 1 }),
        fc.boolean(),
        (asked, offered, cumulative) => {
          const choice = seasonChoice(asked, offered, { cumulative });
          return (
            choice.added.length > 0 &&
            choice.added.every((s) => offered.includes(s)) &&
            offered.includes(choice.season)
          );
        },
      ),
    );
  });
});

describe("playerOpeningSeason", () => {
  it("opens on the newest season when the player has points in it", () => {
    expect(playerOpeningSeason([2027, 2026], [2027, 2026])).toBe(2027);
  });

  it("opens on the only season where the player has points", () => {
    expect(playerOpeningSeason([2027, 2026, 2025], [2026])).toBe(2026);
  });

  it("keeps the newest season with points in several older seasons, or in none", () => {
    expect(playerOpeningSeason([2027, 2026, 2025], [2026, 2025])).toBe(2027);
    expect(playerOpeningSeason([2027, 2026], [])).toBe(2027);
  });

  it("ignores a season with points the ranking does not offer", () => {
    expect(playerOpeningSeason([2027, 2026], [2024])).toBe(2027);
  });

  it("always opens on a season offered", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 1900, max: 2200 }), { minLength: 1 }),
        fc.array(fc.integer({ min: 1900, max: 2200 })),
        (offered, withPoints) => offered.includes(playerOpeningSeason(offered, withPoints)),
      ),
    );
  });
});

describe("seasonToSee", () => {
  it("proposes the newest other season where the player has points", () => {
    expect(seasonToSee(2025, [2027, 2026, 2025], [2026, 2027])).toBe(2027);
    expect(seasonToSee(2027, [2027, 2026, 2025], [2025])).toBe(2025);
  });

  it("proposes nothing without points in another season offered", () => {
    expect(seasonToSee(2027, [2027, 2026], [2027])).toBeNull();
    expect(seasonToSee(2027, [2027, 2026], [2024])).toBeNull();
    expect(seasonToSee(2027, [2027, 2026], [])).toBeNull();
  });
});
