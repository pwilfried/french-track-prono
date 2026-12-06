import { describe, expect, it } from "vitest";

import {
  CURRENT_VERSIONS,
  LEGAL_TEXTS,
  isLegalVersion,
  lastAcceptance,
  pendingTexts,
  requiresConsent,
  type Acceptance,
} from "./consent";

const at = (iso: string) => new Date(iso);
const current = { terms: "2026-12-06", privacy: "2026-12-06" } as const;

describe("pendingTexts", () => {
  it("asks a player who never accepted anything for both texts", () => {
    expect(pendingTexts([], current)).toEqual(["terms", "privacy"]);
  });

  it("asks nothing once both current versions are accepted", () => {
    const accepted: Acceptance[] = [
      { text: "terms", version: "2026-12-06", acceptedAt: at("2026-12-06T10:00:00Z") },
      { text: "privacy", version: "2026-12-06", acceptedAt: at("2026-12-06T10:00:00Z") },
    ];
    expect(pendingTexts(accepted, current)).toEqual([]);
  });

  it("asks again for a text whose version changed since the player accepted it", () => {
    const accepted: Acceptance[] = [
      { text: "terms", version: "2026-12-06", acceptedAt: at("2026-12-06T10:00:00Z") },
      { text: "privacy", version: "2026-12-06", acceptedAt: at("2026-12-06T10:00:00Z") },
    ];
    expect(pendingTexts(accepted, { terms: "2027-03-01", privacy: "2026-12-06" })).toEqual([
      "terms",
    ]);
  });

  it("uses the versions of the code by default", () => {
    const accepted = LEGAL_TEXTS.map((text) => ({
      text,
      version: CURRENT_VERSIONS[text],
      acceptedAt: at("2026-12-06T10:00:00Z"),
    }));
    expect(pendingTexts(accepted)).toEqual([]);
  });
});

describe("lastAcceptance", () => {
  it("returns the latest acceptance of a text, or null", () => {
    const accepted: Acceptance[] = [
      { text: "terms", version: "2026-12-06", acceptedAt: at("2026-12-06T10:00:00Z") },
      { text: "terms", version: "2027-03-01", acceptedAt: at("2027-03-02T08:00:00Z") },
    ];
    expect(lastAcceptance(accepted, "terms")?.version).toBe("2027-03-01");
    expect(lastAcceptance(accepted, "privacy")).toBeNull();
  });
});

describe("isLegalVersion", () => {
  it.each(["2026-12-06", "2027-01-31"])("accepts the date version %s", (version) =>
    expect(isLegalVersion(version)).toBe(true),
  );
  it.each(["", "v1", "2026-13-01", "2026-12-6", "2026-12-06x"])(
    "rejects the version %s",
    (version) => expect(isLegalVersion(version)).toBe(false),
  );
  it("has a valid version for each text in the code", () => {
    for (const text of LEGAL_TEXTS) expect(isLegalVersion(CURRENT_VERSIONS[text])).toBe(true);
  });
});

describe("requiresConsent", () => {
  it.each(["/", "/epreuves/100m-hommes", "/profil", "/profil/reglages", "/ligues", "/admin"])(
    "blocks %s until the current texts are accepted",
    (path) => expect(requiresConsent(path)).toBe(true),
  );

  it.each([
    "/nouvelles-regles",
    "/conditions-utilisation",
    "/confidentialite",
    "/mentions-legales",
    "/profil/supprimer",
    "/au-revoir",
    "/bienvenue",
    "/connexion",
    "/auth/sign-out",
  ])("leaves %s open, to read the texts or leave", (path) =>
    expect(requiresConsent(path)).toBe(false),
  );
});
