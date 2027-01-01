import { describe, expect, it } from "vitest";

import { ALL_NATIONS, isNationCode, nationCodesMatching, nationName, NATIONS } from "./nation";

describe("nations", () => {
  it("lists each code once, by French name", () => {
    expect(new Set(NATIONS.map((n) => n.code)).size).toBe(NATIONS.length);
    const names = NATIONS.map((n) => n.name);
    // É sorts with E, not after Z.
    expect(names.indexOf("Éthiopie")).toBeLessThan(names.indexOf("France"));
  });

  it("knows every nation of athletics, each code and name once, and the codes of neutrals", () => {
    expect(new Set(ALL_NATIONS.map((n) => n.code)).size).toBe(ALL_NATIONS.length);
    expect(new Set(ALL_NATIONS.map((n) => n.name)).size).toBe(ALL_NATIONS.length);
    for (const code of ["FRA", "LUX", "KOS", "HKG", "ART", "LIB"]) {
      expect(isNationCode(code)).toBe(true);
    }
    for (const word of ["DER", "ALI", "DNS", ""]) expect(isNationCode(word)).toBe(false);
  });

  it("names a code in French, and keeps an unknown one", () => {
    expect(nationName("USA")).toBe("États-Unis");
    expect(nationName("XYZ")).toBe("XYZ");
  });

  it("finds a nation by the start of a word of its name, without accents, or by its code", () => {
    expect(nationCodesMatching("jamaï")).toEqual(["JAM"]);
    expect(nationCodesMatching("etats")).toEqual(["USA"]);
    expect(nationCodesMatching("états-unis")).toEqual(["USA"]);
    expect(nationCodesMatching("ivoire")).toEqual(["CIV"]);
    expect(nationCodesMatching("ger")).toEqual(["GER"]);
  });

  it("finds nothing under two letters or in the middle of a word", () => {
    expect(nationCodesMatching("f")).toEqual([]);
    expect(nationCodesMatching("rance")).toEqual([]);
  });
});
