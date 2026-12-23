import { describe, expect, it } from "vitest";

import { messages } from "./messages.fr";

describe("morning recap texts", () => {
  const { place, points } = messages.morningRecap;

  it("says the places won in the league", () => {
    expect(place(2, "Bureau Athlé", 4)).toBe("2e de Bureau Athlé, 2 places gagnées");
    expect(place(1, "Bureau Athlé", 2)).toBe("1er de Bureau Athlé, une place gagnée");
  });

  it("says the places lost, the same place, or just the place when not ranked before", () => {
    expect(place(3, "Bureau Athlé", 2)).toBe("3e de Bureau Athlé, une place perdue");
    expect(place(3, "Bureau Athlé", 3)).toBe("3e de Bureau Athlé, même place qu'avant la soirée");
    expect(place(3, "Bureau Athlé", null)).toBe("3e de Bureau Athlé");
  });

  it("writes the points of the pill", () => {
    expect(points(23)).toBe("+23 pts");
    expect(points(1)).toBe("+1 pt");
  });
});
