import { describe, expect, it } from "vitest";

import { animalsOfDisciplines, familyRankingShown, MIN_FAMILY_PLAYERS } from "./family-ranking";

const known = [
  { name: "100 m", family: "sprint" as const },
  { name: "200 m", family: "sprint" as const },
  { name: "800 m", family: "middle" as const },
  { name: "5000 m", family: "long" as const },
  { name: "Triple saut", family: "horizontal_jumps" as const },
  { name: "Relais 4x100 m", family: "relay" as const },
];

describe("animalsOfDisciplines", () => {
  it("gives each family of the band once, in the order of the profile", () => {
    expect(animalsOfDisciplines(["Triple saut", "200 m", "100 m"], known)).toEqual([
      "guepard",
      "kangourou",
    ]);
  });

  it("puts middle and long distance in the same family", () => {
    expect(animalsOfDisciplines(["5000 m", "800 m"], known)).toEqual(["lievre"]);
  });

  it("leaves out relays and unknown disciplines", () => {
    expect(animalsOfDisciplines(["Relais 4x100 m", "Course en sac"], known)).toEqual([]);
  });
});

describe("familyRankingShown", () => {
  it("shows a family ranking from the minimum number of players who agreed", () => {
    expect(familyRankingShown(MIN_FAMILY_PLAYERS)).toBe(true);
    expect(familyRankingShown(MIN_FAMILY_PLAYERS - 1)).toBe(false);
  });

  it("asks for five players", () => {
    expect(MIN_FAMILY_PLAYERS).toBe(5);
  });
});
