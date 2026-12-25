import { describe, expect, it } from "vitest";

import { messages } from "@/app/messages.fr";

describe("PB and SB labels (#1972)", () => {
  it("writes PB and SB on the athlete row, the sheet and the sorts", () => {
    expect([messages.athleteRow.pb, messages.athleteRow.sb]).toEqual(["PB", "SB"]);
    expect([messages.athlete.record, messages.athlete.season]).toEqual(["PB", "SB"]);
    expect([messages.athletes.sorts.pb, messages.athletes.sorts.sb]).toEqual(["PB", "SB"]);
  });

  it("never uses RP or MPS as a mark label", () => {
    expect(messages.lineup.records('10"02', '10"11')).toBe('PB 10"02, SB 10"11');
    expect(JSON.stringify(messages)).not.toMatch(/\bRP\b|\bMPS\b/);
  });

  it("has one legend that explains both words", () => {
    expect(messages.markLegend).toBe("PB : record perso. SB : meilleure marque de la saison.");
  });

  it("reads the marks in full for screen readers", () => {
    const label = messages.athleteRow.label({
      country: "FRA",
      name: "Alpha",
      event: "100 m hommes",
      price: 12,
      rate: 80,
      level: "toutes compétitions",
      season: "2026-27",
      pb: '10"02',
      sb: '10"11',
    });
    expect(label).toContain('record perso 10"02');
    expect(label).toContain('meilleure marque de la saison 10"11');
    expect(label).not.toMatch(/\bPB\b|\bSB\b/);
  });
});

describe("the bounds of a discipline (#2379)", () => {
  it.each([
    [9, "time", "9,00 s"],
    [62, "time", "1:02"],
    [62.5, "time", "1:02,50"],
    [6900, "time", "1:55:00"],
    [2.6, "distance", "2,60 m"],
    [9400, "points", "9400 pts"],
  ] as const)("writes %d %s as %s", (value, unit, written) => {
    expect(messages.picker.rangeMark(value, unit).replace(/\u00a0|\u202f/g, " ")).toBe(written);
  });
});
