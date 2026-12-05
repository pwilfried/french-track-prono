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
  shownSeason,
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

describe("shownSeason", () => {
  const competition = (startsOn: string, endsOn = startsOn) => ({ startsOn, endsOn });

  it("is the season of the last competition started by today", () => {
    const list = [competition("2027-06-10"), competition("2026-12-13")];
    expect(shownSeason(list, "2027-07-01", DEFAULT_CUTOVER)).toBe(2027);
  });

  it("keeps the season just over until the first competition of the next one", () => {
    const list = [competition("2026-09-11", "2026-09-13"), competition("2026-12-13")];
    expect(shownSeason(list, "2026-10-20", DEFAULT_CUTOVER)).toBe(2026);
    expect(shownSeason(list, "2026-12-13", DEFAULT_CUTOVER)).toBe(2027);
  });

  it("ignores a competition far in the future", () => {
    const list = [competition("2026-12-13"), competition("2099-03-05")];
    expect(shownSeason(list, "2027-01-15", DEFAULT_CUTOVER)).toBe(2027);
  });

  it("is the season of today before any competition", () => {
    expect(shownSeason([competition("2027-06-10")], "2026-11-15", DEFAULT_CUTOVER)).toBe(2027);
    expect(shownSeason([], "2026-09-15", DEFAULT_CUTOVER)).toBe(2026);
  });
});
