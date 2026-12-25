import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { isFullScale, scaleOfCompetition, scoringRulesOf, type ScaleVersion } from "./scale";
import { DEFAULT_RULES } from "./scoring";

const FIRST_LOCK = "2027-08-10T18:00:00.000Z";
const europe = { slug: "europe", firstLockAt: FIRST_LOCK };
const meeting = { slug: "meeting", firstLockAt: "2027-08-20T18:00:00.000Z" };
const first: ScaleVersion = { key: "exact_slot", value: 3, savedAt: "2027-01-01T00:00:00.000Z" };
const saved = (value: number, savedAt: string): ScaleVersion => ({ ...first, value, savedAt });
const exactSlot = (
  versions: ScaleVersion[],
  competition: { slug: string; firstLockAt: string | null },
) => scaleOfCompetition(versions, competition).find((v) => v.key === "exact_slot")?.value;

describe("scaleOfCompetition", () => {
  it("leaves a change made during a competition to the next one", () => {
    const versions = [first, saved(4, "2027-08-11T09:00:00.000Z")];

    expect(exactSlot(versions, europe)).toBe(3);
    expect(exactSlot(versions, meeting)).toBe(4);
  });

  it("applies a change made before the first lock at once, the last one saved", () => {
    const versions = [
      first,
      saved(4, "2027-08-10T09:00:00.000Z"),
      saved(5, "2027-08-10T17:59:59.000Z"),
    ];

    expect(exactSlot(versions, europe)).toBe(5);
  });

  it("counts a change made at the very time of the first lock as too late", () => {
    expect(exactSlot([first, saved(4, FIRST_LOCK)], europe)).toBe(3);
  });

  it("gives the current scale to a competition without an event yet", () => {
    const versions = [first, saved(4, "2027-08-11T09:00:00.000Z")];

    expect(exactSlot(versions, { slug: "coming", firstLockAt: null })).toBe(4);
  });

  it("applies a correction to the competition it corrects, whatever its time, and to no other", () => {
    const versions: ScaleVersion[] = [
      first,
      { ...saved(5, "2027-08-12T09:00:00.000Z"), corrects: "europe" },
      saved(4, "2027-08-13T09:00:00.000Z"),
    ];

    expect(exactSlot(versions, europe)).toBe(5);
    expect(exactSlot(versions, meeting)).toBe(4);
  });

  it("keeps a correction even when the lock moved after a later change", () => {
    const versions: ScaleVersion[] = [
      first,
      { ...saved(5, "2027-08-12T09:00:00.000Z"), corrects: "europe" },
      saved(4, "2027-08-13T09:00:00.000Z"),
    ];

    expect(exactSlot(versions, { slug: "europe", firstLockAt: "2027-08-14T18:00:00.000Z" })).toBe(
      5,
    );
  });

  it("keeps the last of two corrections", () => {
    const versions: ScaleVersion[] = [
      first,
      { ...saved(5, "2027-08-12T09:00:00.000Z"), corrects: "europe" },
      { ...saved(6, "2027-08-12T10:00:00.000Z"), corrects: "europe" },
    ];

    expect(exactSlot(versions, europe)).toBe(6);
  });

  it("gives a past competition the first value of a rule created after it", () => {
    const versions: ScaleVersion[] = [
      first,
      { key: "joker_double", value: 2, savedAt: "2027-09-01T00:00:00.000Z" },
      { key: "joker_double", value: 3, savedAt: "2027-09-02T00:00:00.000Z" },
    ];

    expect(scaleOfCompetition(versions, europe)).toEqual([
      { key: "exact_slot", value: 3 },
      { key: "joker_double", value: 2 },
    ]);
  });

  it("never changes for a competition under way, whatever is saved after its first lock", () => {
    const later = fc.record({
      key: fc.constantFrom("exact_slot", "wrong_place"),
      value: fc.nat(50),
      savedAt: fc
        .integer({ min: 0, max: 1e10 })
        .map((ms) => new Date(Date.parse(FIRST_LOCK) + ms).toISOString()),
    });
    const before = [first, { key: "wrong_place", value: 1, savedAt: first.savedAt }];
    fc.assert(
      fc.property(fc.array(later), (changes) => {
        expect(scaleOfCompetition([...before, ...changes], europe)).toEqual([
          { key: "exact_slot", value: 3 },
          { key: "wrong_place", value: 1 },
        ]);
      }),
    );
  });
});

describe("scoringRulesOf", () => {
  it("names the values for the calculation and leaves out the rules it does not use", () => {
    const values = [
      { key: "exact_slot", value: 4 },
      { key: "mark_near", value: 0 },
      { key: "joker_double", value: 2 },
    ];
    expect(scoringRulesOf(values)).toEqual({ exactSlot: 4, markNear: 0 });
  });

  it("tells a scale with every value from one that misses some", () => {
    expect(isFullScale(DEFAULT_RULES)).toBe(true);
    expect(isFullScale({ ...DEFAULT_RULES, markNear: undefined })).toBe(false);
  });
});
