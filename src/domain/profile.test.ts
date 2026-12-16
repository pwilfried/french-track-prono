import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { suggestedPseudo, validatePseudo } from "./profile";

describe("validatePseudo", () => {
  it("accepts a simple pseudo", () => {
    expect(validatePseudo("Anna")).toEqual({ ok: true, pseudo: "Anna" });
  });

  it("trims spaces around the pseudo", () => {
    expect(validatePseudo("  Anna  ")).toEqual({ ok: true, pseudo: "Anna" });
  });

  it("collapses repeated inner spaces", () => {
    expect(validatePseudo("Anna   Belle")).toEqual({ ok: true, pseudo: "Anna Belle" });
  });

  it("accepts accents, digits and the allowed symbols", () => {
    expect(validatePseudo("Élodie_92-b.c")).toEqual({ ok: true, pseudo: "Élodie_92-b.c" });
  });

  it("accepts an accent typed as a letter plus a combining mark", () => {
    expect(validatePseudo("Eléna")).toEqual({ ok: true, pseudo: "Eléna" });
  });

  it.each(["", " ", "A", "  b  "])("rejects %j as too short", (input) => {
    expect(validatePseudo(input)).toEqual({ ok: false, code: "PSEUDO_INVALID" });
  });

  it("accepts 24 characters and rejects 25", () => {
    expect(validatePseudo("a".repeat(24)).ok).toBe(true);
    expect(validatePseudo("a".repeat(25))).toEqual({ ok: false, code: "PSEUDO_INVALID" });
  });

  it.each([
    ["a Cyrillic look-alike", "\u043Efficier"],
    ["a mathematical letter", "\u{1D49C}nna"],
    ["a zero-width space", "An\u200Bna"],
    ["a right-to-left override", "An\u202Ena"],
  ])("rejects a pseudo with %s (#1762)", (_, input) => {
    expect(validatePseudo(input)).toEqual({ ok: false, code: "PSEUDO_INVALID" });
  });

  it.each(["Anna!", "<b>Anna</b>", "an@na", "Anna😀", "ann/a", "ann\tna"])(
    "rejects %j for a forbidden character",
    (input) => {
      expect(validatePseudo(input)).toEqual({ ok: false, code: "PSEUDO_INVALID" });
    },
  );

  it("always returns a trimmed pseudo of 2 to 24 characters when it accepts", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (input) => {
        const result = validatePseudo(input);
        if (!result.ok) return true;
        const length = [...result.pseudo].length;
        return result.pseudo === result.pseudo.trim() && length >= 2 && length <= 24;
      }),
    );
  });

  it("returns the same pseudo when its own output is validated again", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (input) => {
        const first = validatePseudo(input);
        if (!first.ok) return true;
        const second = validatePseudo(first.pseudo);
        return second.ok && second.pseudo === first.pseudo;
      }),
    );
  });
});

describe("validatePseudo and banned words", () => {
  it.each(["Le Connard", "SuperConnard", "Officiel FFA"])(
    "refuses %j with PSEUDO_BANNED",
    (pseudo) => expect(validatePseudo(pseudo)).toEqual({ ok: false, code: "PSEUDO_BANNED" }),
  );
});

describe("suggestedPseudo", () => {
  it("offers « Joueur » and four digits, a valid pseudo", () => {
    expect(suggestedPseudo(() => 0)).toBe("Joueur1000");
    expect(suggestedPseudo(() => 0.9999)).toBe("Joueur9999");
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), (r) => {
        const pseudo = suggestedPseudo(() => r);
        return /^Joueur\d{4}$/.test(pseudo) && validatePseudo(pseudo).ok;
      }),
    );
  });
});
