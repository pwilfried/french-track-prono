import { describe, expect, it } from "vitest";
import { disciplineKey, matchProgram } from "./program-match";
import type { PdfFinal } from "./program-pdf";

const final = (discipline: string, names: string[]): PdfFinal => ({
  discipline,
  gender: "M",
  time: "19:00",
  athletes: names.map((name) => ({ name, countryCode: "FRA" })),
  pacers: [],
});

const disciplines = [
  { id: "d1", name: "800 m" },
  { id: "d2", name: "Lancer du javelot" },
];
const athletes = [{ athleteId: "a1", name: "Jean Dupont", countryCode: "FRA" }];

describe("matchProgram", () => {
  it("writes 800m and 800 m the same way", () => {
    expect(disciplineKey("800m")).toBe(disciplineKey("800 m"));
  });

  it("matches a discipline written in English to the French name", () => {
    const [m] = matchProgram([final("Javelin Throw", [])], disciplines, athletes);
    expect(m!.discipline?.id).toBe("d2");
  });

  it("flags an unknown discipline instead of guessing", () => {
    const [m] = matchProgram([final("1500m Wheelchair", [])], disciplines, athletes);
    expect(m!.discipline).toBeNull();
  });

  it("matches known athletes and marks the others as new", () => {
    const [m] = matchProgram(
      [final("800m", ["DUPONT Jean", "Zed Inconnu"])],
      disciplines,
      athletes,
    );
    expect(m!.athletes.map((l) => l.status)).toEqual(["matched", "new"]);
  });
});
