import { describe, expect, it } from "vitest";

import { firstLast, isOrderUnknown } from "./athlete-name";

describe("firstLast", () => {
  it.each([
    ["FENKUSTANE Katrin", "Katrin Fenkustane"],
    ["O'DRUSKAN Maeve", "Maeve O'Druskan"],
    ["O’DRUSKAN Maeve", "Maeve O’Druskan"],
    ["MARTIN-TEST Jean-Paul", "Jean-Paul Martin-Test"],
    ["VAN DER WEKTEST Anna Lena", "Anna Lena Van Der Wektest"],
    ["van den TEST Bram", "Bram van den Test"],
    ["McTESTER Ann", "Ann McTester"],
    ["MCTESTER Ann", "Ann McTester"],
    ["ÉXEMPLÈS Zoé", "Zoé Éxemplès"],
    ["EXEMPLE J.", "J. Exemple"],
  ])("writes « %s » as « %s »", (printed, name) => {
    expect(firstLast(printed)).toBe(name);
  });

  it.each(["Katrin Fenkustane", "Bram van den Test", "Ann McTester", "Alice O'Druskan"])(
    "keeps « %s », already first name first",
    (name) => {
      expect(firstLast(name)).toBe(name);
    },
  );

  it("only lowers the capitals of a surname printed last", () => {
    expect(firstLast("Katrin FENKUSTANE")).toBe("Katrin Fenkustane");
    expect(firstLast("Bram van den TEST")).toBe("Bram van den Test");
  });

  it("keeps a name all in capitals as printed: nothing tells the surname", () => {
    expect(firstLast("PACE SOFIA")).toBe("PACE SOFIA");
    expect(isOrderUnknown("PACE SOFIA")).toBe(true);
    expect(isOrderUnknown("PACE Sofia")).toBe(false);
    expect(isOrderUnknown("Sofia Pace")).toBe(false);
  });
});
