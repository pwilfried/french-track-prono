import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { ANIMALS } from "./band";
import { BIB_COLORS } from "./bib";
import {
  ACCESSORIES,
  DEFAULT_OUTFIT,
  SINGLET_PATTERNS,
  canWear,
  outfitOf,
  validateOutfit,
  type Outfit,
  plainOutfit,
} from "./outfit";

const typed = {
  animal: "ours",
  pattern: "band",
  color: "blue",
  patternColor: "gold",
  number: "42",
  accessory: "glasses",
};

describe("plainOutfit", () => {
  it("draws the hare in a plain singlet of the bib's colour", () => {
    expect(plainOutfit({ number: 12, color: "gold" })).toEqual({
      ...DEFAULT_OUTFIT,
      number: 12,
      color: "gold",
      patternColor: "gold",
    });
  });
});

describe("validateOutfit", () => {
  it("accepts an outfit made of the parts of the game", () => {
    expect(validateOutfit(typed)).toEqual({ ok: true, outfit: { ...typed, number: 42 } });
  });

  it.each([
    [{ animal: "dragon" }, "OUTFIT_INVALID"],
    [{ animal: "" }, "OUTFIT_INVALID"],
    [{ pattern: "dots" }, "OUTFIT_INVALID"],
    [{ accessory: "crown" }, "OUTFIT_INVALID"],
    [{ color: "pink" }, "BIB_COLOR_INVALID"],
    [{ patternColor: "pink" }, "BIB_COLOR_INVALID"],
    [{ pattern: "plain", patternColor: "pink" }, "BIB_COLOR_INVALID"],
    [{ number: "1000" }, "BIB_NUMBER_INVALID"],
    [{ number: "007" }, "BIB_NUMBER_INVALID"],
  ])("refuses %j with %s", (change, code) => {
    expect(validateOutfit({ ...typed, ...change })).toEqual({ ok: false, code });
  });

  it.each(["band", "diag", "side"])(
    "refuses the pattern %s in the singlet's own colour",
    (pattern) => {
      expect(validateOutfit({ ...typed, pattern, patternColor: "blue" })).toEqual({
        ok: false,
        code: "OUTFIT_COLORS_SAME",
      });
    },
  );

  it("accepts twice the same colour on a plain singlet, where the pattern is not drawn", () => {
    expect(validateOutfit({ ...typed, pattern: "plain", patternColor: "blue" }).ok).toBe(true);
  });
});

describe("canWear", () => {
  const outfit: Outfit = { ...DEFAULT_OUTFIT, animal: "lievre", accessory: "none" };
  const nothing = { animals: ["lievre" as const], laurel: false };

  it("lets a new player wear the hare, the headband and the glasses", () => {
    for (const accessory of ["none", "headband", "glasses"] as const)
      expect(canWear({ ...outfit, accessory }, nothing)).toBe(true);
  });

  it("asks for a point in its family before another animal", () => {
    expect(canWear({ ...outfit, animal: "ours" }, nothing)).toBe(false);
    expect(
      canWear({ ...outfit, animal: "ours" }, { ...nothing, animals: ["lievre", "ours"] }),
    ).toBe(true);
  });

  it("asks for a league won before the laurel", () => {
    expect(canWear({ ...outfit, accessory: "laurel" }, nothing)).toBe(false);
    expect(canWear({ ...outfit, accessory: "laurel" }, { ...nothing, laurel: true })).toBe(true);
  });
});

describe("outfitOf", () => {
  const arbitrary = fc.record({
    animal: fc.constantFrom(...ANIMALS),
    pattern: fc.constantFrom(...SINGLET_PATTERNS),
    color: fc.constantFrom(...BIB_COLORS),
    patternColor: fc.constantFrom(...BIB_COLORS),
    number: fc.integer({ min: 0, max: 999 }),
    accessory: fc.constantFrom(...ACCESSORIES),
  });

  it("keeps a stored outfit that follows the rules, and gives the default one otherwise", () => {
    fc.assert(
      fc.property(arbitrary, (outfit) => {
        const follows = outfit.pattern === "plain" || outfit.color !== outfit.patternColor;
        expect(outfitOf(outfit)).toEqual(follows ? outfit : DEFAULT_OUTFIT);
      }),
    );
  });

  it.each([{ animal: "dragon" }, { number: 1000 }, { number: null }, { accessory: undefined }])(
    "gives the default outfit for a stored value outside the rules: %j",
    (change) => {
      expect(outfitOf({ ...DEFAULT_OUTFIT, number: 42, ...change })).toEqual(DEFAULT_OUTFIT);
    },
  );
});
