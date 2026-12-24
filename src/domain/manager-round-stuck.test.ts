import { describe, expect, it } from "vitest";

import { isRoundStuck } from "./manager-round-stuck";

const now = new Date("2026-12-24T12:00:00Z");

describe("isRoundStuck", () => {
  it("keeps a round that ends later running", () => {
    expect(isRoundStuck("2026-12-24T21:00:00Z", now)).toBe(false);
  });
  it("leaves the job its 5 minutes after the end", () => {
    expect(isRoundStuck("2026-12-24T11:55:00Z", now)).toBe(false);
  });
  it("calls a round stuck once it is over by more than 5 minutes", () => {
    expect(isRoundStuck("2026-12-24T11:54:59Z", now)).toBe(true);
  });
});
