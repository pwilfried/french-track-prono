import { describe, expect, it } from "vitest";
import { disciplineKey, enteredCount, isNearName, matchProgram } from "./program-match";
import type { PdfFinal } from "./program-pdf";

const final = (discipline: string, names: string[]): PdfFinal => ({
  discipline,
  gender: "M",
  time: "19:00",
  athletes: names.map((name) => ({ name, countryCode: "FRA" })),
  pacers: [],
  relay: /relay/i.test(discipline),
  sameCountryTeams: [],
});

const disciplines = [
  { id: "d1", name: "800 m" },
  { id: "d2", name: "Javelot" },
  { id: "d3", name: "Relais mixte 4x100 m" },
  { id: "d4", name: "Mile" },
  { id: "d5", name: "110 m haies" },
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

  it("matches hurdles, a mixed relay and the mile, and never a para event", () => {
    const names = ["110m Hurdles", "4x100m Relay", "Mile", "400m Para"].map(
      (d) =>
        matchProgram(
          [{ ...final(d, []), gender: d.includes("Relay") ? "X" : "M" }],
          disciplines,
          athletes,
        )[0]!.discipline?.id ?? null,
    );
    expect(names).toEqual(["d5", "d3", "d4", null]);
  });

  it("flags an unknown discipline instead of guessing", () => {
    const catalogue = [...disciplines, { id: "d6", name: "1500 m" }];
    const [m] = matchProgram([final("1500m Wheelchair", [])], catalogue, athletes);
    expect(m!.discipline).toBeNull();
  });

  it("recognises an unknown discipline once the admin added it as written", () => {
    const added = [
      ...disciplines,
      { id: "d6", name: "1500 m" },
      { id: "d7", name: "1500m Wheelchair" },
    ];
    const [m] = matchProgram([final("1500m Wheelchair", [])], added, athletes);
    expect(m!.discipline?.id).toBe("d7");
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

describe("isNearName", () => {
  it("asks the admin about a name close to a known one, never about the same name", () => {
    const [m] = matchProgram(
      [final("800m", ["DUPONT Jean", "DUPONTE Jean", "NOUVEAU Paul"])],
      disciplines,
      athletes,
    );
    expect(m!.athletes.map(isNearName)).toEqual([false, true, false]);
  });

  it("counts one entry for two lines of the same country in a relay", () => {
    const [m] = matchProgram([final("4x100m Relay", ["FRA", "FRA"])], disciplines, [
      { athleteId: "t1", name: "France", countryCode: "FRA", team: true, gender: "M" },
    ]);
    expect(m!.athletes).toHaveLength(2);
    expect(enteredCount(m!.athletes)).toBe(1);
  });

  it("counts every distinct athlete of an ordinary final", () => {
    const [m] = matchProgram(
      [final("800m", ["Jean Dupont", "Paul Martin"])],
      disciplines,
      athletes,
    );
    expect(enteredCount(m!.athletes)).toBe(2);
  });
});
