import { describe, expect, it } from "vitest";

import { parisToUtc } from "./competition";
import { eveningDates, eveningWhen, isNight } from "./evening-date";

const at = (paris: string) => ({ startsAt: parisToUtc(paris) });
const NOW = new Date(parisToUtc("2027-01-05T18:00"));

describe("isNight", () => {
  it("is true from midnight to 6 am in Paris, when the date is not the evening's", () => {
    expect(isNight(at("2027-01-07T00:00").startsAt)).toBe(true);
    expect(isNight(at("2027-01-07T05:59").startsAt)).toBe(true);
    expect(isNight(at("2027-01-07T06:00").startsAt)).toBe(false);
    expect(isNight(at("2027-01-06T23:59").startsAt)).toBe(false);
  });
});

describe("a night the clocks change (#3087)", () => {
  // UTC instants: Paris goes from 2 am to 3 am on 28 March 2027, from 3 am to 2 am on 31 October.
  it.each([
    ["5:59 am in March", "2027-03-28T03:59:00Z", true, "2027-03-28"],
    ["6 am in March", "2027-03-28T04:00:00Z", false, "2027-03-28"],
    ["the first 2:30 am in October", "2027-10-31T00:30:00Z", true, "2027-10-31"],
    ["the second 2:30 am in October", "2027-10-31T01:30:00Z", true, "2027-10-31"],
    ["5:59 am in October", "2027-10-31T04:59:00Z", true, "2027-10-31"],
    ["6 am in October", "2027-10-31T05:00:00Z", false, "2027-10-31"],
  ])("dates a final at %s", (_, startsAt, night, day) => {
    expect(isNight(startsAt)).toBe(night);
    expect(eveningDates([{ startsAt }])).toEqual({ first: day, last: day });
  });
});

describe("eveningDates", () => {
  it("gives the true Paris dates of the events, whatever their order", () => {
    expect(eveningDates([at("2027-01-07T01:00"), at("2027-01-06T22:00")])).toEqual({
      first: "2027-01-06",
      last: "2027-01-07",
    });
  });

  it("never gives the day before a night with no event before midnight (#3054)", () => {
    expect(eveningDates([at("2027-01-20T03:30")])).toEqual({
      first: "2027-01-20",
      last: "2027-01-20",
    });
  });
});

describe("eveningWhen", () => {
  it("names yesterday, tonight and tomorrow against now", () => {
    expect(eveningWhen([at("2027-01-04T20:00")], NOW)).toBe("yesterday");
    expect(eveningWhen([at("2027-01-05T20:00")], NOW)).toBe("tonight");
    expect(eveningWhen([at("2027-01-06T20:00")], NOW)).toBe("tomorrow");
    expect(eveningWhen([at("2027-01-03T20:00")], NOW)).toBe("other");
    expect(eveningWhen([at("2027-01-07T20:00")], NOW)).toBe("other");
  });

  it("keeps the night until 6 am in the evening before", () => {
    const night = new Date(parisToUtc("2027-01-06T02:00"));
    expect(eveningWhen([at("2027-01-06T05:00")], NOW)).toBe("tonight");
    expect(eveningWhen([at("2027-01-05T20:00")], night)).toBe("tonight");
    expect(eveningWhen([at("2027-01-04T20:00")], night)).toBe("yesterday");
  });

  it("says tomorrow only for a first event whose true date is tomorrow (#3054)", () => {
    // Thursday 7 at 5 am, seen on Tuesday 5: the day after tomorrow.
    expect(eveningWhen([at("2027-01-07T05:00")], NOW)).toBe("other");
    expect(eveningWhen([at("2027-01-07T01:00"), at("2027-01-06T22:00")], NOW)).toBe("tomorrow");
    // Seen at 1 am on Wednesday 6, a final of Wednesday evening is not « tomorrow ».
    const night = new Date(parisToUtc("2027-01-06T01:00"));
    expect(eveningWhen([at("2027-01-06T20:00")], night)).toBe("other");
  });
});
