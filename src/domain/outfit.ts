import { ANIMALS, type Animal } from "./band";
import { DEFAULT_BIB, validateBib, isBibColor, type Bib, type BibColor } from "./bib";

/** How the two colours of a singlet are laid out: plain, a chest band, a sash, side panels. */
export const SINGLET_PATTERNS = ["plain", "band", "diag", "side"] as const;
export type SingletPattern = (typeof SINGLET_PATTERNS)[number];

export const ACCESSORIES = ["none", "headband", "glasses", "laurel"] as const;
export type Accessory = (typeof ACCESSORIES)[number];

/**
 * The player's outfit (#2579): the bib (its number, its colour being the singlet's), an animal, a
 * pattern in a second colour and an accessory. The database checks the same lists.
 */
export type Outfit = Bib & {
  animal: Animal;
  pattern: SingletPattern;
  /** Different from `color`, except on a plain singlet, where it is not drawn. */
  patternColor: BibColor;
  accessory: Accessory;
};

/** Shown when a stored outfit breaks the rules (never expected: the database checks the same). */
export const DEFAULT_OUTFIT: Outfit = {
  ...DEFAULT_BIB,
  animal: "lievre",
  pattern: "plain",
  patternColor: DEFAULT_BIB.color,
  accessory: "none",
};

/** The hare in a plain singlet of the bib's colour: drawn when the outfit cannot be read. */
export function plainOutfit(bib: Bib): Outfit {
  return { ...DEFAULT_OUTFIT, ...bib, patternColor: bib.color };
}

/** What the player won: the hare is everyone's, the rest comes with points and trophies. */
export type OutfitUnlocks = {
  /** The hare, and the animal of each family where the player scored a point, any season. */
  animals: Animal[];
  /** Won a predictions league of at least 4 players (its gold trophy). */
  laurel: boolean;
};

/** An outfit as typed in a form. */
export type OutfitInput = Record<keyof Outfit, string>;

export type OutfitResult =
  | { ok: true; outfit: Outfit }
  | {
      ok: false;
      code: "OUTFIT_INVALID" | "OUTFIT_COLORS_SAME" | "BIB_NUMBER_INVALID" | "BIB_COLOR_INVALID";
    };

function isOneOf<T>(list: readonly T[], value: unknown): value is T {
  return (list as readonly unknown[]).includes(value);
}

/** Checks an outfit typed in a form; `canWear` then tells whether the player won it. */
export function validateOutfit(input: OutfitInput): OutfitResult {
  const { animal, pattern, patternColor, accessory } = input;
  const bib = validateBib(input.number, input.color);
  if (!bib.ok) return bib;
  if (!isBibColor(patternColor)) return { ok: false, code: "BIB_COLOR_INVALID" };
  if (
    !isOneOf(ANIMALS, animal) ||
    !isOneOf(SINGLET_PATTERNS, pattern) ||
    !isOneOf(ACCESSORIES, accessory)
  ) {
    return { ok: false, code: "OUTFIT_INVALID" };
  }
  if (pattern !== "plain" && patternColor === bib.bib.color) {
    return { ok: false, code: "OUTFIT_COLORS_SAME" };
  }
  return { ok: true, outfit: { ...bib.bib, animal, pattern, patternColor, accessory } };
}

/** Whether the player won every part of the outfit. */
export function canWear(outfit: Outfit, unlocks: OutfitUnlocks): boolean {
  return (
    (outfit.animal === "lievre" || unlocks.animals.includes(outfit.animal)) &&
    (outfit.accessory !== "laurel" || unlocks.laurel)
  );
}

/** An outfit read from storage, or the default one when it breaks the rules. */
export function outfitOf(stored: Record<keyof Outfit, unknown>): Outfit {
  const result = validateOutfit({
    animal: String(stored.animal),
    pattern: String(stored.pattern),
    color: String(stored.color),
    patternColor: String(stored.patternColor),
    number: String(stored.number),
    accessory: String(stored.accessory),
  });
  return result.ok ? result.outfit : DEFAULT_OUTFIT;
}
