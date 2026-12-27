import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { DISCIPLINE_FAMILIES, MARK_UNITS } from "./discipline";
import {
  isInRange,
  isValidRange,
  markExample,
  markFormat,
  markInputMode,
  readMark,
  suggestedRange,
} from "./mark-range";

/** Bounds an admin could set; the real ones are in the database (#2379). */
const RANGE = {
  "100 m": { min: 9, max: 14 },
  "400 m": { min: 42, max: 65 },
  "800 m": { min: 95, max: 160 },
  "1500 m": { min: 200, max: 330 },
  "3000 m steeple": { min: 450, max: 720 },
  Marathon: { min: 6900, max: 12600 },
  "Relais 4x400 m": { min: 170, max: 240 },
  "Saut en longueur": { min: 5, max: 9.5 },
  "Saut en hauteur": { min: 1.5, max: 2.6 },
  Décathlon: { min: 6000, max: 9400 },
};

describe("readMark", () => {
  it.each([
    ["9.58 for a 100 m", "time", "100 m", "9.58", 9.58],
    ["2:05:30 for a marathon", "time", "Marathon", "2:05:30", 7530],
    ["2m04 for a high jump", "distance", "Saut en hauteur", "2m04", 2.04],
    ["9 126 pts for a decathlon", "points", "Décathlon", "9 126 pts", 9126],
    ["4,02 for a 1500 m", "time", "1500 m", "4,02", 242],
    ["4.02 for a 1500 m", "time", "1500 m", "4.02", 242],
    ["4'02 for a 1500 m", "time", "1500 m", "4'02", 242],
    ["3'35\"20 for a 1500 m", "time", "1500 m", "3'35\"20", 215.2],
    ["7,45 for a steeple", "time", "3000 m steeple", "7,45", 465],
    ["7,45 for a long jump", "distance", "Saut en longueur", "7,45", 7.45],
    ["10,85 for a 100 m", "time", "100 m", "10,85", 10.85],
    ["1'59 for an 800 m", "time", "800 m", "1'59", 119],
  ] as const)("reads %s", (_, unit, discipline, text, value) => {
    expect(readMark(text, unit, RANGE[discipline])).toBeCloseTo(value);
  });

  it.each([
    ["a 300-digit long jump", "distance", "Saut en longueur", `8${"0".repeat(297)}989`],
    ["a 1500 m in 2 minutes", "time", "1500 m", "2:00.00"],
    ["a 100 m in 15 seconds", "time", "100 m", "15.00"],
    ["a 400 m in 1,10 (neither 1.10 s nor 1:10)", "time", "400 m", "1,10"],
    ["a high jump of 3 m", "distance", "Saut en hauteur", "3.00"],
    ["a marathon in 5 hours", "time", "Marathon", "5:00:00"],
    ["a decathlon of 12 000 points", "points", "Décathlon", "12000"],
  ] as const)("refuses %s as out of range", (_, unit, discipline, text) => {
    expect(readMark(text, unit, RANGE[discipline])).toBe("out_of_range");
  });

  it("follows the bounds it is given, included", () => {
    expect(readMark("62.00", "time", { min: 45, max: 62 })).toBe(62);
    expect(readMark("62.00", "time", { min: 45, max: 61.99 })).toBe("out_of_range");
  });

  it("accepts the mark already saved, out of the range set since (#2552)", () => {
    const range = { min: 9, max: 13 };
    expect(readMark("14.00", "time", range, 14)).toBe(14);
    expect(readMark("14.01", "time", range, 14)).toBe("out_of_range");
    expect(readMark("14.00", "time", range, null)).toBe("out_of_range");
    // Typed « 4,02 » when it was saved, read as 4:02 then and now.
    expect(readMark("4,02", "time", { min: 200, max: 240 }, 242)).toBe(242);
  });

  it("refuses a mark that does not read as one", () => {
    expect(readMark("vite", "time", RANGE["100 m"])).toBe("bad_mark");
  });

  it("accepts any mark read as finite and inside its range", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...MARK_UNITS),
        fc.constantFrom(...Object.values(RANGE)),
        fc.oneof(
          fc.stringMatching(/^\d{1,400}([.,]\d{1,3})?$/),
          fc.stringMatching(/^\d{1,3}(:\d{1,3}){0,2}(\.\d{1,2})?$/),
          fc.stringMatching(/^\d{1,3}(['’]\d{1,2}){0,2}("\d{1,2})?$/),
          fc.string(),
        ),
        (unit, range, text) => {
          const value = readMark(text, unit, range);
          if (typeof value !== "number") return;
          expect(Number.isFinite(value)).toBe(true);
          expect(isInRange(value, range)).toBe(true);
        },
      ),
    );
  });
});

describe("isValidRange", () => {
  it.each([
    [45.94, 62.5],
    [0.01, 99999.99],
    [6000, 9400],
  ])("accepts %d to %d", (min, max) => {
    expect(isValidRange({ min, max })).toBe(true);
  });

  it.each([
    ["the same twice", 60, 60],
    ["a minimum over the maximum", 70, 60],
    ["a minimum of zero", 0, 60],
    ["a negative minimum", -5, 60],
    ["a maximum no mark reaches", 45, 100000],
    ["a minimum in thousandths", 45.005, 60],
    ["a maximum in thousandths", 45, 60.005],
    ["no number", 45, NaN],
  ])("refuses %s", (_, min, max) => {
    expect(isValidRange({ min, max })).toBe(false);
  });
});

describe("suggestedRange", () => {
  it.each([
    ["a 400 m hurdles", "time", 46, 60, { min: 43.5, max: 65 }],
    ["an 800 m", "time", 101, 131, { min: 95, max: 140 }],
    ["a 10 000 m", "time", 1571, 2000, { min: 1490, max: 2100 }],
    ["a marathon", "time", 7200, 10000, { min: 6840, max: 10500 }],
    ["a high jump", "distance", 1.8, 2.4, { min: 1.7, max: 2.6 }],
    ["a decathlon", "points", 7000, 9000, { min: 6650, max: 9450 }],
  ] as const)(
    "leaves 5 %% around the marks of %s, rounded outwards",
    (_, unit, low, high, range) => {
      expect(suggestedRange({ count: 10, lowest: low, highest: high }, unit)).toEqual(range);
    },
  );

  it("suggests nothing from fewer than ten marks", () => {
    expect(suggestedRange({ count: 9, lowest: 46, highest: 60 }, "time")).toBeNull();
  });

  it("suggests nothing the admin could not save", () => {
    expect(suggestedRange({ count: 10, lowest: 0.02, highest: 0.03 }, "distance")).toBeNull();
  });

  it("always holds the marks it comes from", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...MARK_UNITS),
        fc.integer({ min: 100, max: 900000 }),
        fc.integer({ min: 0, max: 900000 }),
        (unit, low, more) => {
          const marks = { count: 10, lowest: low / 100, highest: (low + more) / 100 };
          const range = suggestedRange(marks, unit);
          if (!range) return;
          expect(isInRange(marks.lowest, range) && isInRange(marks.highest, range)).toBe(true);
        },
      ),
    );
  });
});

describe("markInputMode", () => {
  it("offers digits for points, a decimal pad for metres and sprints, letters for long races", () => {
    expect(markInputMode("points", "combined")).toBe("numeric");
    expect(markInputMode("distance", "throws")).toBe("decimal");
    expect(markInputMode("time", "sprint")).toBe("decimal");
    expect(markInputMode("time", "middle")).toBe("text");
  });
});

describe("markFormat", () => {
  it.each([
    ["a 100 m", "time", "100 m", "seconds"],
    ["a 1500 m", "time", "1500 m", "minutes"],
    ["a 4x400 m relay", "time", "Relais 4x400 m", "minutes"],
    ["a marathon", "time", "Marathon", "hours"],
    ["a high jump", "distance", "Saut en hauteur", "metres"],
    ["a decathlon", "points", "Décathlon", "points"],
  ] as const)("writes %s as %s", (_, unit, discipline, format) => {
    expect(markFormat(unit, RANGE[discipline])).toBe(format);
  });
});

describe("markExample", () => {
  it.each([
    ["time", "sprint", "100 m", "10.85"],
    ["time", "long", "Marathon", "2:06:30.00"],
    ["time", "relay", "Relais 4x400 m", "3:00.50"],
    ["distance", "vertical_jumps", "Saut en hauteur", "2.30"],
    ["points", "combined", "Décathlon", "8250"],
  ] as const)("shows a %s mark of the %s %s as %s", (unit, family, discipline, example) => {
    expect(markExample(unit, RANGE[discipline], family, discipline)).toBe(example);
  });

  it("shows a mark of the family for a discipline it does not know", () => {
    expect(markExample("time", { min: 90, max: 900 }, "middle", "Mile")).toBe("4:01.20");
  });

  it("follows the bounds: the middle of them when its own example is out", () => {
    expect(markExample("time", { min: 14, max: 18 }, "sprint", "100 m")).toBe("16.00");
    expect(markExample("distance", { min: 1, max: 2 }, "sprint")).toBe("1.50");
  });

  it("gives every family and unit an example the bounds accept", () => {
    for (const unit of MARK_UNITS) {
      for (const family of [undefined, ...DISCIPLINE_FAMILIES]) {
        for (const range of Object.values(RANGE)) {
          const read = readMark(markExample(unit, range, family), unit, range);
          expect(typeof read, `${unit} ${family} ${range.min}`).toBe("number");
        }
      }
    }
  });
});
