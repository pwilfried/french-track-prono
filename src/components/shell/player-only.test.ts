import { describe, expect, it } from "vitest";

import { isBackOffice, isWelcomeTour } from "./player-only";

describe("isBackOffice", () => {
  it("is the admin pages only", () => {
    expect(isBackOffice("/admin")).toBe(true);
    expect(isBackOffice("/admin/competitions/x")).toBe(true);
    expect(isBackOffice("/administration-legale")).toBe(false);
    expect(isBackOffice("/epreuves")).toBe(false);
    expect(isBackOffice(null)).toBe(false);
  });
});

describe("isWelcomeTour", () => {
  it("is the welcome tour page only, shown full screen", () => {
    expect(isWelcomeTour("/visite")).toBe(true);
    expect(isWelcomeTour("/")).toBe(false);
    expect(isWelcomeTour("/bienvenue")).toBe(false);
    expect(isWelcomeTour(null)).toBe(false);
  });
});
