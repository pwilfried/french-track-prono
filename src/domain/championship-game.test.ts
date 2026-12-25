import { describe, expect, it } from "vitest";

import { championshipGameState } from "./championship-game";

describe("championshipGameState", () => {
  it("reads to create, draft or published", () => {
    expect(championshipGameState(null)).toBe("new");
    expect(championshipGameState({ publishedAt: null })).toBe("draft");
    expect(championshipGameState({ publishedAt: "2027-08-01T10:00:00Z" })).toBe("published");
  });
});
