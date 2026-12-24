import { describe, expect, it } from "vitest";

import { suggestionPageKey } from "./suggestion-page";

describe("suggestionPageKey", () => {
  it.each([
    ["/", "home"],
    ["/ligues", "leagues"],
    ["/ligues/abc-123?vue=classement", "league"],
    ["/ligues/rejoindre", "leagues"],
    ["/epreuves/100m-f", "event"],
    ["/competitions/euro-2026", "competition"],
    ["/profil/reglages", "settings"],
    ["/profil", "profile"],
    ["/n-importe-quoi", "other"],
  ])("names %s as %s", (path, key) => {
    expect(suggestionPageKey(path)).toBe(key);
  });

  it("returns null for an empty page", () => {
    expect(suggestionPageKey("  ")).toBeNull();
  });

  it("never depends on the league id or name", () => {
    expect(suggestionPageKey("/ligues/les-lievres-du-mercredi")).toBe(
      suggestionPageKey("/ligues/42"),
    );
  });
});
