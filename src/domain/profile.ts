import { isBannedName, LATIN_LETTERS } from "./banned-names";

export type PseudoResult =
  { ok: true; pseudo: string } | { ok: false; code: "PSEUDO_INVALID" | "PSEUDO_BANNED" };

const MIN_LENGTH = 2;
/** The longest pseudo, in characters. */
export const PSEUDO_MAX_LENGTH = 24;
const MAX_LENGTH = PSEUDO_MAX_LENGTH;
// Latin letters (with accents), digits, space, underscore, hyphen and dot: no look-alike letter
// from another script (#1762).
const ALLOWED = new RegExp(`^[${LATIN_LETTERS}0-9 _.-]+$`, "u");

/** Cleans a pseudo (trim, repeated spaces collapsed, accents composed) and checks the rules. */
export function validatePseudo(input: string): PseudoResult {
  const pseudo = input.normalize("NFC").replace(/ {2,}/g, " ").trim();
  const length = [...pseudo].length; // characters, not UTF-16 units: same as the database check
  if (length < MIN_LENGTH || length > MAX_LENGTH || !ALLOWED.test(pseudo)) {
    return { ok: false, code: "PSEUDO_INVALID" };
  }
  // Seen by every player: the same banned words as public leagues (#344).
  if (isBannedName(pseudo)) return { ok: false, code: "PSEUDO_BANNED" };
  return { ok: true, pseudo };
}

/**
 * The pseudo the back-office offers to replace an offensive one (#1213): « Joueur » and four
 * digits. `random` is in [0, 1).
 */
export function suggestedPseudo(random: () => number = Math.random): string {
  return `Joueur${1000 + Math.floor(random() * 9000)}`;
}
