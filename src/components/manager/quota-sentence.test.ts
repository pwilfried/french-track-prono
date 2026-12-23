import { describe, expect, it } from "vitest";

import { quotaSentence } from "./quota-sentence";

const q = (family: "sprint" | "distance" | "field", min: number, minPerSex: number) => ({
  family,
  min,
  minPerSex,
  maxPerSex: 4,
});

describe("quotaSentence", () => {
  it("says one short sentence when every family has the same quota", () => {
    const quotas = [q("sprint", 2, 1), q("distance", 2, 1), q("field", 2, 1)];
    expect(quotaSentence(quotas)).toBe("Prends au moins 1 femme et 1 homme dans chaque famille.");
  });

  it("quotes the number of athletes of each sex from the league, not a fixed 1", () => {
    const quotas = [q("sprint", 4, 2), q("distance", 4, 2)];
    expect(quotaSentence(quotas)).toBe("Prends au moins 2 femmes et 2 hommes dans chaque famille.");
  });

  it("says nothing about sex when minPerSex is 0", () => {
    const quotas = [q("sprint", 3, 0), q("distance", 3, 0)];
    expect(quotaSentence(quotas)).toBe("Prends au moins 3 athlètes dans chaque famille.");
    expect(quotaSentence(quotas)).not.toMatch(/femme|homme/);
  });

  it("says nothing when no family asks for anyone", () => {
    expect(quotaSentence([q("sprint", 0, 0), q("distance", 0, 0)])).toBe("");
  });

  it("names each family when the quotas differ", () => {
    const quotas = [q("sprint", 2, 1), q("distance", 4, 2), q("field", 3, 0)];
    expect(quotaSentence(quotas)).toBe(
      "Au moins : sprint et haies, 1 femme et 1 homme ; demi-fond et fond, 2 femmes et 2 hommes ; concours, 3 athlètes.",
    );
  });

  it("keeps the sexes as a part of a larger total", () => {
    expect(quotaSentence([q("sprint", 4, 1), q("distance", 4, 1)])).toBe(
      "Prends au moins 4 athlètes, dont 1 femme et 1 homme dans chaque famille.",
    );
  });

  it("counts the larger of min and twice minPerSex, as the build does", () => {
    const quotas = [q("sprint", 1, 1), q("distance", 4, 0)];
    expect(quotaSentence(quotas)).toBe(
      "Au moins : sprint et haies, 1 femme et 1 homme ; demi-fond et fond, 4 athlètes.",
    );
  });
});
