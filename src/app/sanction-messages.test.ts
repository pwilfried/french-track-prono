import { describe, expect, it } from "vitest";

import { messages } from "./messages.fr";

const text = messages.sanctions;
const plain = (s: string) => s.replaceAll(" ", " ");

describe("the texts of a suspension", () => {
  it("writes the end in Paris time, whatever the time of the server", () => {
    expect(plain(text.until(new Date("2026-12-29T17:40:00Z")))).toBe(
      "Jusqu'au mardi 29 décembre à 18 h 40",
    );
    // Past midnight in Paris, still the day before in UTC.
    expect(plain(text.until(new Date("2026-07-31T22:00:00Z")))).toBe(
      "Jusqu'au samedi 1er août à 0 h",
    );
    expect(plain(text.short(new Date("2026-12-31T23:30:00Z")))).toBe(
      "Suspendu jusqu'au 1er janvier",
    );
  });

  it("gives no date for good", () => {
    expect(text.short(null)).toBe("Compte suspendu");
  });

  it("does not count days on the last one", () => {
    expect(plain(text.backIn(5))).toBe("Retour dans 5 jours");
    expect(plain(text.backIn(1))).toBe("Retour dans moins de 24 h");
  });
});
