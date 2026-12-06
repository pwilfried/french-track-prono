// Consent to the terms of use and the privacy policy (#1341). Each text carries a version, the
// day it was last changed (YYYY-MM-DD). A player plays only once they accepted the current version
// of both; a new version asks them again, once.

export const LEGAL_TEXTS = ["terms", "privacy"] as const;
export type LegalText = (typeof LEGAL_TEXTS)[number];
export type LegalVersions = Record<LegalText, string>;

/**
 * The versions in force. Change one (and add its summary of changes in `messages.consent.changes`)
 * when its text changes: every signed-in player sees « Nos règles ont changé » once.
 */
export const CURRENT_VERSIONS: LegalVersions = { terms: "2026-12-06", privacy: "2026-12-06" };

/** One version of a text the player accepted, and when. */
export type Acceptance = { text: LegalText; version: string; acceptedAt: Date };

/** The texts whose version in force the player has not accepted yet, in the order of LEGAL_TEXTS. */
export function pendingTexts(
  accepted: readonly Acceptance[],
  current: LegalVersions = CURRENT_VERSIONS,
): LegalText[] {
  return LEGAL_TEXTS.filter(
    (text) => !accepted.some((a) => a.text === text && a.version === current[text]),
  );
}

/** The latest acceptance of a text, or null when the player never accepted it. */
export function lastAcceptance(
  accepted: readonly Acceptance[],
  text: LegalText,
): Acceptance | null {
  let last: Acceptance | null = null;
  for (const a of accepted) {
    if (a.text === text && (!last || a.acceptedAt > last.acceptedAt)) last = a;
  }
  return last;
}

/** A version is a real calendar day, written YYYY-MM-DD. */
export function isLegalVersion(version: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(version)) return false;
  const day = new Date(`${version}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === version;
}

// Pages a signed-in player can open before accepting the texts in force: the texts themselves,
// the screen to accept them, account deletion (to refuse), and what is open without a profile.
const OPEN_PREFIXES = [
  "/nouvelles-regles",
  "/conditions-utilisation",
  "/confidentialite",
  "/mentions-legales",
  "/profil/supprimer",
  "/au-revoir",
  "/bienvenue",
  "/connexion",
  "/auth",
];

/** True when a signed-in player who has not accepted the texts in force must accept them first. */
export function requiresConsent(pathname: string): boolean {
  return !OPEN_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}
