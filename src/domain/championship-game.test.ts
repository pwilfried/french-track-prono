import { describe, expect, it } from "vitest";

import { championshipGameState, isLocked } from "./championship-game";

describe("championshipGameState", () => {
  it("reads to create, draft or published", () => {
    expect(championshipGameState(null)).toBe("new");
    expect(championshipGameState({ publishedAt: null })).toBe("draft");
    expect(championshipGameState({ publishedAt: "2027-08-01T10:00:00Z" })).toBe("published");
  });
});

describe("isLocked", () => {
  it("locks a game from the instant of its lock", () => {
    const lockAt = "2027-08-01T10:00:00Z";
    expect(isLocked(lockAt, new Date("2027-08-01T09:59:59Z"))).toBe(false);
    expect(isLocked(lockAt, new Date("2027-08-01T10:00:00Z"))).toBe(true);
  });
});
