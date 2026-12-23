import { describe, expect, it } from "vitest";

import {
  diagramOf,
  favourites,
  parseRecordYear,
  recordGenders,
  SHEET_LIMITS,
  tidySheetText,
} from "./discipline-sheet";

const ALL_DISCIPLINES = [
  "50 m",
  "60 m",
  "100 m",
  "150 m",
  "200 m",
  "300 m",
  "400 m",
  "60 m haies",
  "100 m haies",
  "110 m haies",
  "400 m haies",
  "800 m",
  "1000 m",
  "1500 m",
  "Mile",
  "2000 m",
  "3000 m",
  "3000 m steeple",
  "5000 m",
  "10 000 m",
  "Marathon",
  "Relais 4x100 m",
  "Relais 4x400 m",
  "Relais mixte 4x100 m",
  "Relais mixte 4x400 m",
  "Saut en longueur",
  "Triple saut",
  "Saut en hauteur",
  "Saut à la perche",
  "Lancer du poids",
  "Lancer du disque",
  "Lancer du marteau",
  "Javelot",
  "Heptathlon",
  "Décathlon",
  "Pentathlon",
];

describe("tidySheetText", () => {
  it("collapses the spaces and the line breaks, and clears an empty text", () => {
    expect(tidySheetText("  Une   ligne\ndroite.  ")).toBe("Une ligne droite.");
    expect(tidySheetText("   ")).toBeNull();
  });

  it("keeps the bounds of the base", () => {
    expect(SHEET_LIMITS).toEqual({ description: 400, tip: 300, holder: 80 });
  });
});

describe("parseRecordYear", () => {
  it("reads a plausible year and refuses the rest", () => {
    expect(parseRecordYear("1988")).toBe(1988);
    expect(parseRecordYear("88")).toBeNull();
    expect(parseRecordYear("2200")).toBeNull();
    expect(parseRecordYear("19a8")).toBeNull();
  });
});

describe("recordGenders", () => {
  it("offers women and men, and mixed only for a mixed relay", () => {
    expect(recordGenders("100 m")).toEqual(["F", "M"]);
    expect(recordGenders("Relais mixte 4x400 m")).toEqual(["X"]);
  });
});

describe("diagramOf", () => {
  it("draws each of the 36 disciplines of the base", () => {
    for (const name of ALL_DISCIPLINES) {
      expect(diagramOf(name, "F") ?? diagramOf(name, "M"), name).not.toBeNull();
    }
  });

  it("draws nothing for a discipline it does not know", () => {
    expect(diagramOf("Course en sac", "F")).toBeNull();
  });

  it("places the hurdles of the 60 m by sex, as the 2026 indoor table says", () => {
    expect(diagramOf("60 m haies", "M")).toEqual({
      kind: "hurdles",
      metres: 60,
      count: 5,
      heightCm: 106.7,
      first: 13.72,
      between: 9.14,
      last: 9.72,
    });
    expect(diagramOf("60 m haies", "F")).toMatchObject({ heightCm: 84, first: 13, last: 13 });
  });

  it("gives the 400 m hurdles their height by sex", () => {
    expect(diagramOf("400 m haies", "M")).toEqual({ kind: "lap_hurdles", heightCm: 91.4 });
    expect(diagramOf("400 m haies", "F")).toEqual({ kind: "lap_hurdles", heightCm: 76.2 });
  });

  it("counts the laps of the middle and long races", () => {
    expect(diagramOf("1500 m", "F")).toEqual({ kind: "laps", metres: 1500, quarters: 15 });
    expect(diagramOf("10 000 m", "M")).toEqual({ kind: "laps", metres: 10000, quarters: 100 });
  });

  it("lists the events of a combined event by sex, the indoor heptathlon of the men included", () => {
    expect(diagramOf("Heptathlon", "M")).toMatchObject({
      kind: "combined",
      events: ["60 m", "Longueur", "Poids", "Hauteur", "60 m haies", "Perche", "1000 m"],
    });
    expect(diagramOf("Pentathlon", "F")).toMatchObject({
      events: ["60 m haies", "Hauteur", "Poids", "Longueur", "800 m"],
    });
    expect(diagramOf("Pentathlon", "M")).toBeNull();
  });
});

describe("favourites", () => {
  const entry = (id: string, seasonBest: string | null) => ({
    athleteId: id,
    slug: id,
    name: id,
    countryCode: "FRA",
    seasonBest,
  });
  const race = { unit: "time" as const, lowerIsBetter: true };

  it("takes the three best season bests of the start list, best first", () => {
    const list = favourites(
      [
        entry("a", "11.02"),
        entry("b", "10.96"),
        entry("c", null),
        entry("d", "10.99"),
        entry("e", "11.20"),
      ],
      race,
      null,
    );
    expect(list.map((f) => f.athleteId)).toEqual(["b", "d", "a"]);
    expect(list[0]).toMatchObject({ mark: "10.96", odds: null });
  });

  it("puts the highest mark first in a jump", () => {
    const list = favourites(
      [entry("a", "2.31"), entry("b", "2.36")],
      { unit: "distance", lowerIsBetter: false },
      null,
    );
    expect(list.map((f) => f.athleteId)).toEqual(["b", "a"]);
  });

  it("follows the odds when the event has some: the shortest first", () => {
    const list = favourites([entry("a", "10.90"), entry("b", "11.10"), entry("c", "11.00")], race, {
      proposed: [
        { athleteId: "a", odds: 3 },
        { athleteId: "b", odds: 1.8 },
        { athleteId: "c", odds: 2.5 },
      ],
      other: 8,
    });
    expect(list.map((f) => [f.athleteId, f.odds])).toEqual([
      ["b", 1.8],
      ["c", 2.5],
      ["a", 3],
    ]);
  });

  it("gives nothing when no one has a season best", () => {
    expect(favourites([entry("a", null)], race, null)).toEqual([]);
  });
});
