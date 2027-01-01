import { describe, expect, it } from "vitest";
import { disciplineKey, enteredCount, isNearName, matchProgram, wantedName } from "./program-match";
import type { PdfFinal } from "./program-pdf";
import { eventDiscipline } from "./race-history";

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

describe("wantedName", () => {
  it.each(["Mile", "1 Mile", "One Mile", "1 MILE"])("reads « %s » as the mile", (title) => {
    expect(wantedName(final(title, []))).toBe("Mile");
  });

  it.each(["2 Miles", "Two Mile", "11 Mile", "1.5 Mile", "1/2 Mile", "Half Mile", "1 Mile Relay"])(
    "never reads « %s » as the mile (#2936)",
    (title) => {
      expect(wantedName({ ...final(title, []), relay: /relay/i.test(title) })).toBe(title);
    },
  );

  it.each([
    "1 Mile Wheelchair",
    "1500m Wheel-chair",
    "4x100m Universal Relay",
    "100m T12B",
    "100m T.54",
    "400m Handicap",
    "Shot Put Seated",
    // Replayed by the v0.76.2 break check (#2936).
    "One Mile T54",
    "1 mile fauteuil",
    "100m WHEEL-CHAIRS",
    "100m [T54A]",
    "100m T11/T12",
    "100m T53+54",
    "Shot Put F.41",
    "100m handi sport",
    "Universal 4x100m Relay",
  ])("leaves the para event « %s » unknown", (title) => {
    expect(wantedName(final(title, []))).toBe(title);
    expect(eventDiscipline(title)).toBeNull();
  });

  it.each([
    ["100m F 20:15", "100 m"],
    ["Shot Put U20 F", "Lancer du poids"],
    ["100m Parade Women", "100 m"],
    ["4x100m Relay", "Relais 4x100 m"],
    ["100m F.20:15", "100 m"],
    ["100m F 20h15", "100 m"],
    ["100m Universiade", "100 m"],
    ["Javelin F.60", "Javelot"],
  ])("still recognises the ordinary title « %s »", (title, name) => {
    expect(wantedName(final(title, []))).toBe(name);
  });
});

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

describe("the lines of a final (#2921)", () => {
  const time = { unit: "time", lowerIsBetter: true, markRange: { min: 9, max: 14 } } as const;
  const points = {
    unit: "points",
    lowerIsBetter: false,
    markRange: { min: 6000, max: 9400 },
  } as const;
  const marks = (
    personalBest?: string,
    seasonBest?: string,
    rules: typeof time | typeof points = time,
  ) => {
    const printed = { name: "NOUVEAU Zed", countryCode: "FRA", personalBest, seasonBest };
    const [m] = matchProgram(
      [{ ...final("800m", []), athletes: [printed] }],
      [{ id: "d1", name: "800 m", marks: rules }],
      athletes,
    );
    const { row } = m!.athletes[0]!;
    return [row.personalBest, row.seasonBest];
  };

  it("writes the names « First Last », as the catalogue", () => {
    const [m] = matchProgram([final("800m", ["NOUVEAU Zed"])], disciplines, athletes);
    expect(m!.athletes[0]!.row.name).toBe("Zed Nouveau");
  });

  it("keeps the PB and SB, written like the marks of the catalogue", () => {
    expect(marks("10,4", "10.72")).toEqual(["10.40", "10.72"]);
    expect(marks("8125", "8050", points)).toEqual(["8125", "8050"]);
    expect(marks(undefined, "10.72")).toEqual([null, "10.72"]);
  });

  it("leaves a mark empty when it cannot be read or is not plausible", () => {
    expect(marks("10.72w", "10.80")).toEqual([null, "10.80"]);
    expect(marks("1:42.43", "10.80")).toEqual([null, "10.80"]);
    expect(marks("12", "10.80")).toEqual([null, "10.80"]);
  });

  it("keeps neither when the SB beats the PB: the columns are doubtful", () => {
    expect(marks("10.72", "10.40")).toEqual([null, null]);
    expect(marks("8050", "8125", points)).toEqual([null, null]);
  });

  it("keeps no mark for a discipline of unknown rules", () => {
    const printed = { name: "NOUVEAU Zed", countryCode: "FRA", personalBest: "10.40" };
    const [m] = matchProgram(
      [{ ...final("800m", []), athletes: [printed] }],
      disciplines,
      athletes,
    );
    expect(m!.athletes[0]!.row.personalBest).toBeNull();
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
