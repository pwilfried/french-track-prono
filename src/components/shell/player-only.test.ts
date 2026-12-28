import { describe, expect, it } from "vitest";

import { isBackOffice, isFullScreen } from "./player-only";

describe("isBackOffice", () => {
  it("is the admin pages only", () => {
    expect(isBackOffice("/admin")).toBe(true);
    expect(isBackOffice("/admin/competitions/x")).toBe(true);
    expect(isBackOffice("/administration-legale")).toBe(false);
    expect(isBackOffice("/epreuves")).toBe(false);
    expect(isBackOffice(null)).toBe(false);
  });
});

describe("isFullScreen", () => {
  it("is the welcome tour and the install page only", () => {
    expect(isFullScreen("/visite")).toBe(true);
    expect(isFullScreen("/installer")).toBe(true);
    expect(isFullScreen("/")).toBe(false);
    expect(isFullScreen("/bienvenue")).toBe(false);
    expect(isFullScreen(null)).toBe(false);
  });
});
