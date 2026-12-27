import { describe, expect, it } from "vitest";

import type { Performance } from "./performance";
import { recordGaps, type KnownRecord } from "./record-gap";

const DAY = "2027-06-01";
const line = (mark: string | null, records: Performance["records"]): Performance => ({
  athleteId: "a1",
  status: "ok",
  place: 4,
  mark,
  records,
});
const known = (
  kind: "pb" | "sb",
  mark: string,
  value: number,
  date: string | null,
): KnownRecord => ({
  athleteId: "a1",
  kind,
  mark,
  value,
  date,
});
const pb = known("pb", "10.85", 10.85, "2025-07-01");

describe("recordGaps", () => {
  it("tells a PB ticked with a mark that does not beat the known one", () => {
    expect(recordGaps([line("10.99", ["pb"])], [pb], "time", DAY)).toEqual([
      { athleteId: "a1", kind: "pb", mark: "10.99", known: "10.85" },
    ]);
  });

  it("says nothing of a better or equal mark, of a box left empty, or without a known record", () => {
    expect(recordGaps([line("10.80", ["pb"])], [pb], "time", DAY)).toEqual([]);
    expect(recordGaps([line("10.85", ["pb"])], [pb], "time", DAY)).toEqual([]);
    expect(recordGaps([line("10.99", ["nr"])], [pb], "time", DAY)).toEqual([]);
    expect(recordGaps([line(null, ["pb"])], [pb], "time", DAY)).toEqual([]);
    expect(recordGaps([line("10.99", ["pb"])], [], "time", DAY)).toEqual([]);
    expect(recordGaps([line("10.99", ["pb"])], [{ ...pb, athleteId: "a2" }], "time", DAY)).toEqual(
      [],
    );
  });

  it("reads a distance the other way: a shorter jump is the worse one", () => {
    const jump = known("pb", "7.10", 7.1, "2025-07-01");

    expect(recordGaps([line("7.01", ["pb"])], [jump], "distance", DAY)).toHaveLength(1);
    expect(recordGaps([line("7.12", ["pb"])], [jump], "distance", DAY)).toEqual([]);
  });

  it("compares an SB with the same year only, or with one whose date is unknown", () => {
    const check = (date: string | null) =>
      recordGaps([line("10.99", ["sb"])], [known("sb", "10.90", 10.9, date)], "time", DAY);

    expect(check("2027-05-01")).toHaveLength(1);
    expect(check(null)).toHaveLength(1);
    expect(check("2026-08-01")).toEqual([]);
  });

  it("ignores a record set after the event: the box was right that day", () => {
    const later = { ...pb, date: "2027-07-01" };

    expect(recordGaps([line("10.99", ["pb"])], [later], "time", DAY)).toEqual([]);
  });
});
