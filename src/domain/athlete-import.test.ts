import { describe, expect, it } from "vitest";

import { athleteImportReport, parseAthletesCsv, type AthleteImportRow } from "./athlete-import";
import type { Discipline } from "./discipline";

const discipline = (name: string, unit: Discipline["unit"]): Discipline => ({
  name,
  family: unit === "time" ? "sprint" : "horizontal_jumps",
  unit,
  lowerIsBetter: unit === "time",
  tolerance: 0.1,
  chronoMargin: 0.1,
  markRange: { min: 9, max: 14 },
});
const disciplines = [
  discipline("100 m", "time"),
  discipline("200 m", "time"),
  discipline("Saut en longueur", "distance"),
];

const row = (fields: Partial<AthleteImportRow>): AthleteImportRow => ({
  name: "Zélie Inventée",
  countryCode: "FRA",
  gender: "F",
  mainDiscipline: "100 m",
  otherDisciplines: [],
  pb: "",
  sb: "",
  ...fields,
});

describe("parseAthletesCsv", () => {
  it("reads a header in any order, with semicolons, and splits the other disciplines", () => {
    expect(
      parseAthletesCsv(
        "Pays;Nom;Sexe;Discipline;Autres disciplines;PB;SB\nFRA;Zélie Inventée;F;100 m;200 m | Saut en longueur;11.02;11.10",
      ),
    ).toEqual({
      rows: [row({ otherDisciplines: ["200 m", "Saut en longueur"], pb: "11.02", sb: "11.10" })],
    });
  });

  it("reads the columns in the documented order without a header, with tabs", () => {
    expect(parseAthletesCsv("Zélie Inventée\tFRA\tF\t100 m\t\t11.02")).toEqual({
      rows: [row({ pb: "11.02" })],
    });
  });

  it("detects commas and skips blank lines", () => {
    expect(parseAthletesCsv("Zélie Inventée,fra,f,100 m\n\n")).toEqual({
      rows: [row({ countryCode: "FRA", gender: "f" })],
    });
  });

  it("explains an empty paste and a paste too long", () => {
    expect(parseAthletesCsv("  \n ")).toEqual({ error: "CSV_EMPTY" });
    expect(parseAthletesCsv("Nom;Pays\n")).toEqual({ error: "CSV_EMPTY" });
    const long = Array.from({ length: 501 }, (_, i) => `Athlete ${i};FRA;F;100 m`).join("\n");
    expect(parseAthletesCsv(long)).toEqual({ error: "CSV_TOO_LONG" });
  });
});

describe("parseAthletesCsv on a start list", () => {
  const startList = [
    "Women 100m",
    "Heat 1 Start Time 19:05",
    "Rank Name Country Date of birth PB SB",
    "1 INVENTEE Zélie FRA 9 AUG 1997 11.02 11.10",
    "2 EXEMPLE Zoé FRA 1 MAR 1999 11.20 11.35",
    "Men Long Jump",
    "Ranking",
    "1 TESTEUR Léo FRA 2000 8.10 8.20",
  ].join("\n");

  it("reads the athletes of a start list and skips titles and headers without noise", () => {
    const parsed = parseAthletesCsv(startList);
    expect(parsed).toEqual({
      rows: [
        row({ name: "INVENTEE Zélie", pb: "11.02", sb: "11.10" }),
        row({ name: "EXEMPLE Zoé", pb: "11.20", sb: "11.35" }),
        row({
          name: "TESTEUR Léo",
          gender: "M",
          mainDiscipline: "Saut en longueur",
        }),
      ],
    });
  });

  it("proposes the record and the season best when the header has both columns", () => {
    const parsed = parseAthletesCsv("100m Women\nPB SB\n1 INVENTEE Zélie FRA 11.02 11.10");
    expect(parsed).toEqual({
      rows: [row({ name: "INVENTEE Zélie", pb: "11.02", sb: "11.10" })],
    });
  });

  it("leaves a semicolon list to the column reader", () => {
    expect(parseAthletesCsv("Zélie Inventée;FRA;F;100 m")).toEqual({
      rows: [row({})],
    });
  });
});

describe("athleteImportReport", () => {
  const known = [
    { athleteId: "1", slug: "zelie-inventee", name: "Zélie Inventée", countryCode: "FRA" },
    { athleteId: "2", slug: "nora-fictive", name: "Nora Fictive", countryCode: "BEL" },
  ];

  it("creates an unknown athlete with their disciplines and marks", () => {
    const [line] = athleteImportReport(
      [
        row({
          name: "  Léa   Nouvelle ",
          gender: "femme",
          mainDiscipline: "100 M",
          otherDisciplines: ["saut en longueur"],
          pb: "11,02",
          sb: "11.10",
        }),
      ],
      known,
      disciplines,
    );

    expect(line).toEqual({
      row: expect.anything(),
      status: "new",
      draft: {
        name: "Léa Nouvelle",
        countryCode: "FRA",
        gender: "F",
        slug: "lea-nouvelle",
        disciplines: [
          { discipline: "100 m", isPrimary: true },
          { discipline: "Saut en longueur", isPrimary: false },
        ],
        records: [
          { discipline: "100 m", kind: "pr", mark: "11,02", value: 11.02 },
          { discipline: "100 m", kind: "sb", mark: "11.10", value: 11.1 },
        ],
      },
    });
  });

  it("says an athlete of the same country within three edits is already known", () => {
    const [exact, misspelt] = athleteImportReport(
      [row({ name: "INVENTEE Zélie" }), row({ name: "Zelie Inventé" })],
      known,
      disciplines,
    );

    expect(exact).toMatchObject({ status: "known", athlete: { athleteId: "1" } });
    expect(misspelt).toMatchObject({ status: "known", athlete: { athleteId: "1" } });
  });

  it("asks to confirm a close name from another country, or a line repeated in the paste", () => {
    const [otherCountry, first, repeated] = athleteImportReport(
      [
        row({ name: "Nora Fictive", countryCode: "FRA" }),
        row({ name: "Ana Neuve" }),
        row({ name: "Ana Neuves" }),
      ],
      known,
      disciplines,
    );

    expect(otherCountry).toMatchObject({ status: "to_confirm", athlete: { athleteId: "2" } });
    expect(first).toMatchObject({ status: "new" });
    expect(repeated).toMatchObject({ status: "to_confirm", athlete: null });
  });

  it("asks to confirm the same surname, country and sex under another first name (#2924)", () => {
    const mondo = {
      athleteId: "3",
      slug: "mondo-inventis",
      name: "Mondo Inventis",
      countryCode: "SWE",
      gender: "M" as const,
    };
    const line = (gender: string, variants?: string[]) =>
      athleteImportReport(
        [row({ name: "INVENTIS Armandus", countryCode: "SWE", gender })],
        [{ ...mondo, variants }],
        disciplines,
      )[0];

    expect(line("M")).toMatchObject({ status: "to_confirm", athlete: { athleteId: "3" } });
    expect(line("F")).toMatchObject({ status: "new" });
    // A first name one letter away may be a sibling.
    expect(line("M", ["Armandas Inventis"])).toMatchObject({ status: "to_confirm" });
    expect(line("M", ["Armandus Inventis"])).toMatchObject({ status: "known" });
  });

  it("tells a man from a woman of the same name (#3343)", () => {
    const man = { ...known[0]!, name: "Camille Homo", gender: "M" as const };
    const report = (genders: string[], catalogue = [man]) =>
      athleteImportReport(
        genders.map((gender) => row({ name: "Camille Homo", gender })),
        catalogue,
        disciplines,
      );

    // The other sex may be a mistake on the file: a question, never « already known ».
    expect(report(["F", "M"])).toMatchObject([
      { status: "to_confirm", athlete: { athleteId: "1" }, draft: { gender: "F" } },
      { status: "known", athlete: { athleteId: "1" } },
    ]);
    expect(report(["F", "M", "F"], [])).toMatchObject([
      { status: "new" },
      { status: "new" },
      { status: "to_confirm", athlete: null },
    ]);
  });

  it("explains each invalid line", () => {
    const report = athleteImportReport(
      [
        row({ name: "" }),
        row({ name: "x".repeat(81) }),
        row({ countryCode: "FR" }),
        row({ gender: "?" }),
        row({ mainDiscipline: "" }),
        row({ mainDiscipline: "Lancer de tong" }),
        row({ otherDisciplines: ["Lancer de tong"] }),
        row({ pb: "vite" }),
      ],
      known,
      disciplines,
    );

    expect(report.map((l) => (l.status === "invalid" ? l.problem : l.status))).toEqual([
      "NAME_MISSING",
      "NAME_TOO_LONG",
      "COUNTRY_INVALID",
      "GENDER_INVALID",
      "DISCIPLINE_MISSING",
      "DISCIPLINE_UNKNOWN",
      "DISCIPLINE_UNKNOWN",
      "MARK_INVALID",
    ]);
  });
});
