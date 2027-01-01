import { describe, expect, it } from "vitest";

import {
  STADIUM_ZONES,
  searchZones,
  zoneCity,
  zoneOfCity,
  competitionDays,
  cutsOfDays,
  dayIndexes,
  isTimeZone,
  lockInstant,
  scheduleProgram,
  stadiumInstant,
  startingCuts,
  suggestDayCuts,
  dayRuns,
  moveRun,
} from "./program-time";

describe("program time", () => {
  it("converts a stadium time to an instant, summer and winter", () => {
    expect(stadiumInstant("2027-06-28", "15:30", "Europe/London")).toBe("2027-06-28T14:30:00.000Z");
    expect(stadiumInstant("2027-01-10", "15:30", "Europe/Paris")).toBe("2027-01-10T14:30:00.000Z");
    expect(stadiumInstant("2027-06-28", "15:30", "America/New_York")).toBe(
      "2027-06-28T19:30:00.000Z",
    );
  });

  it("rejects an invalid date, time or zone", () => {
    expect(stadiumInstant("2027-02-30", "15:30", "Europe/Paris")).toBeNull();
    expect(stadiumInstant("2027-06-28", "25:30", "Europe/Paris")).toBeNull();
    expect(stadiumInstant("2027-06-28", "15:30", "Nowhere/City")).toBeNull();
  });

  it("locks 5 minutes before the start by default", () => {
    expect(lockInstant("2027-06-28T14:30:00.000Z")).toBe("2027-06-28T14:25:00.000Z");
  });

  it("suggests the cut where times go back, and numbers the days", () => {
    const cuts = suggestDayCuts(["10:00", "18:00", null, "09:30", "12:00"]);
    expect(cuts).toEqual([3]);
    expect(dayIndexes(5, cuts)).toEqual([0, 0, 0, 1, 1]);
  });

  it("lists every day of a competition, bounded", () => {
    expect(competitionDays("2027-07-10", "2027-07-11")).toEqual(["2027-07-10", "2027-07-11"]);
    expect(competitionDays("2027-07-10", "2027-07-10")).toEqual(["2027-07-10"]);
    expect(competitionDays("2027-07-11", "2027-07-10")).toEqual(["2027-07-11"]);
    expect(competitionDays("2027-07-01", "2028-07-01")).toHaveLength(14);
  });

  it("schedules each event on its day in the stadium's time, locked 5 minutes before", () => {
    const days = ["2027-07-10", "2027-07-11"];
    expect(scheduleProgram(["18:00", "20:00", "17:00"], days, [2], "Europe/London")).toEqual([
      {
        day: "2027-07-10",
        startsAt: "2027-07-10T17:00:00.000Z",
        locksAt: "2027-07-10T16:55:00.000Z",
      },
      {
        day: "2027-07-10",
        startsAt: "2027-07-10T19:00:00.000Z",
        locksAt: "2027-07-10T18:55:00.000Z",
      },
      {
        day: "2027-07-11",
        startsAt: "2027-07-11T16:00:00.000Z",
        locksAt: "2027-07-11T15:55:00.000Z",
      },
    ]);
  });

  it("gives no instant to an event without a time, and keeps extra cuts on the last day", () => {
    const [none, last] = scheduleProgram([null, "10:00"], ["2027-07-10"], [1], "Europe/Paris");
    expect(none).toEqual({ day: "2027-07-10", startsAt: null, locksAt: null });
    expect(last!.day).toBe("2027-07-10");
  });

  it("offers only time zones the runtime knows", () => {
    expect(STADIUM_ZONES.every(isTimeZone)).toBe(true);
    expect(STADIUM_ZONES).toContain("Europe/Paris");
  });
});

describe("the day of each event (#3056)", () => {
  const days = ["2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08"];
  const at = (time: string | null, day?: string) => ({ time, ...(day ? { day } : {}) });

  it("puts an event on the day that starts with it, whatever the days before hold", () => {
    // Only « Friday starts with » is chosen; 1 is « — », past the last event.
    expect(dayIndexes(1, [1, 1, 0])).toEqual([3]);
    expect(scheduleProgram(["19:20"], days, [1, 1, 0], "America/Los_Angeles")[0]!.day).toBe(
      "2027-01-08",
    );
  });

  it("writes the cuts of the days chosen, an empty day past the last event", () => {
    expect(cutsOfDays([3, 3], 4)).toEqual([2, 2, 0]);
    expect(cutsOfDays([0, 1, 1, 3], 4)).toEqual([1, 4, 3]);
    expect(dayIndexes(4, cutsOfDays([0, 1, 1, 3], 4))).toEqual([0, 1, 1, 3]);
    expect(cutsOfDays([0, 0], 1)).toEqual([]);
  });

  it("takes the day printed above each event, before the times that start over", () => {
    const finals = [at("19:00", days[1]), at("18:00", days[1]), at("20:00", days[3])];
    const { cuts, source } = startingCuts(finals, days);
    expect(dayIndexes(3, cuts)).toEqual([1, 1, 3]);
    expect(source).toBe("printed");
  });

  it("cuts where times start over when a day is not printed, or is not of the competition", () => {
    const expected = [0, 1];
    for (const finals of [
      [at("19:00"), at("18:00")],
      [at("19:00"), at("18:00", days[3])],
      [at("19:00", "2026-01-05"), at("18:00", "2026-01-06")],
      [at("19:00", days[3]), at("18:00", days[0])],
    ]) {
      const { cuts, source } = startingCuts(finals, days);
      expect(dayIndexes(2, cuts)).toEqual(expected);
      expect(source).toBe("times");
    }
    expect(startingCuts([at("18:00"), at("19:00")], days)).toEqual({
      cuts: [2, 2, 2],
      source: "none",
    });
  });

  it("moves a whole evening to another day, and the next ones only when they are in the way", () => {
    const runs = [0, 0, 1];
    expect(dayRuns(runs)).toEqual([
      { day: 0, first: 0, last: 1 },
      { day: 1, first: 2, last: 2 },
    ]);
    expect(moveRun(runs, 0, 2)).toEqual([2, 2, 3]);
    expect(moveRun(runs, 1, 3)).toEqual([0, 0, 3]);
    expect(moveRun([2, 2, 3], 1, 1)).toEqual([0, 0, 1]);
    expect(moveRun([0], 0, 3)).toEqual([3]);
  });
});

describe("time zones searched by city", () => {
  const zones = [
    "Europe/Paris",
    "America/Sao_Paulo",
    "America/Argentina/Buenos_Aires",
    "Asia/Qatar",
  ];
  const labels = { "Asia/Qatar": "Doha" };

  it("names the city of a zone", () => {
    expect(zoneCity("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
  });

  it("finds a zone by its city, accents and case aside, or by its French label", () => {
    expect(searchZones(zones, "são paulo", labels)).toEqual(["America/Sao_Paulo"]);
    expect(searchZones(zones, "doha", labels)).toEqual(["Asia/Qatar"]);
    expect(searchZones(zones, "", labels)).toEqual(zones);
  });

  it("guesses the zone of the competition's city, and never Paris by default", () => {
    expect(zoneOfCity(zones, "Doha", labels)).toBe("Asia/Qatar");
    expect(zoneOfCity(zones, "Ostrava", labels)).toBe("");
    expect(zoneOfCity(zones, null, labels)).toBe("");
  });
});
