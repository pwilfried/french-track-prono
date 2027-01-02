import { describe, expect, it } from "vitest";

import { athleteSlug, importReport, levenshtein, parseStartListCsv } from "./start-list-import";

describe("parseStartListCsv", () => {
  it("reads a header in any order, with commas", () => {
    expect(
      parseStartListCsv("Pays,Nom,SB\nUSA,Sha'Carri Richardson,10.71\nLCA,Julien Alfred,10.75"),
    ).toEqual({
      rows: [
        {
          name: "Sha'Carri Richardson",
          countryCode: "USA",
          seasonBest: "10.71",
          personalBest: null,
        },
        { name: "Julien Alfred", countryCode: "LCA", seasonBest: "10.75", personalBest: null },
      ],
    });
  });

  it("detects tabs and semicolons, and guesses the columns without a header", () => {
    expect(parseStartListCsv("RICHARDSON Sha'carri\tUSA\t10.71")).toEqual({
      rows: [
        {
          name: "RICHARDSON Sha'carri",
          countryCode: "USA",
          seasonBest: "10.71",
          personalBest: null,
        },
      ],
    });
    expect(parseStartListCsv("Julien Alfred;LCA")).toEqual({
      rows: [{ name: "Julien Alfred", countryCode: "LCA", seasonBest: null, personalBest: null }],
    });
  });

  it("accepts a missing SB column and skips blank lines", () => {
    expect(parseStartListCsv("Nom,Pays\n\nJulien Alfred,LCA\n")).toEqual({
      rows: [{ name: "Julien Alfred", countryCode: "LCA", seasonBest: null, personalBest: null }],
    });
  });

  it("reads the official table: title line, Nom + Prénom, Nat., dashes, PB", () => {
    const text =
      "60 m Femmes\nNom\tPrénom\tNat.\tSB\tPB\nDUPONT\tAlice\tFRA\t7.34\t7.29\nDE LA TEST\tMarie Lou\tITA\t-\t7.19";
    expect(parseStartListCsv(text)).toEqual({
      rows: [
        { name: "DUPONT Alice", countryCode: "FRA", seasonBest: "7.34", personalBest: "7.29" },
        {
          name: "DE LA TEST Marie Lou",
          countryCode: "ITA",
          seasonBest: null,
          personalBest: "7.19",
        },
      ],
    });
  });

  it("explains an empty paste or a paste without names", () => {
    expect(parseStartListCsv("  \n ")).toEqual({ error: "CSV_EMPTY" });
    expect(parseStartListCsv("10.71,10.75\n10.80,10.82")).toEqual({ error: "CSV_NO_NAME" });
  });
});

describe("levenshtein", () => {
  it("counts the edits between two words", () => {
    expect(levenshtein("kitten", "sitting")).toBe(3);
    expect(levenshtein("", "abc")).toBe(3);
    expect(levenshtein("same", "same")).toBe(0);
  });
});

describe("importReport", () => {
  const candidates = [
    { athleteId: "1", name: "Sha'Carri Richardson", countryCode: "USA" },
    { athleteId: "2", name: "Julien Alfred", countryCode: "LCA" },
    { athleteId: "3", name: "Melissa Jefferson-Wooden", countryCode: "USA" },
    { athleteId: "4", name: "Tia Clayton", countryCode: "JAM" },
    { athleteId: "5", name: "Tina Clayton", countryCode: "JAM" },
    { athleteId: "6", name: "Gina Lückenkemper", countryCode: "GER" },
    { athleteId: "7", name: "Shericka Jackson", countryCode: "JAM" },
    { athleteId: "8", name: "Daryll Neita", countryCode: "GBR" },
  ];
  const row = (name: string) => ({ name, countryCode: null, seasonBest: null, personalBest: null });

  it("matches misspelt names and asks about another first name or several athletes", () => {
    const report = importReport(
      [
        row("RICHARDSON Sha'carri"),
        row("Alfred Julien"),
        row("Melissa Jefferson Wooden"),
        row("Gina Luckenkemper"),
        row("Shericka Jakson"),
        row("NEITA Daryl"),
        row("Julian Alfred"),
        row("T. Clayton"),
      ],
      candidates,
    );

    expect(report.map((l) => l.status)).toEqual([
      "matched",
      "matched",
      "matched",
      "matched",
      "matched",
      "ambiguous",
      "ambiguous",
      "ambiguous",
    ]);
    expect(report[0]).toMatchObject({ status: "matched", athlete: { athleteId: "1" } });
    expect(report[7]).toMatchObject({ choices: [{ athleteId: "4" }, { athleteId: "5" }] });
  });

  it("proposes to create an athlete nobody resembles", () => {
    expect(importReport([row("Gémima Joseph")], candidates)).toEqual([
      { row: row("Gémima Joseph"), status: "new" },
    ]);
  });
});

describe("the same surname under another first name (#2924)", () => {
  const catalogue = [
    { athleteId: "mondo", name: "Mondo Inventis", countryCode: "SWE", gender: "M" as const },
    { athleteId: "jo", name: "Jo van Fictif", countryCode: "NED", gender: "M" as const },
    { athleteId: "lia", name: "Lia Test-Exemple", countryCode: "FRA", gender: "F" as const },
    { athleteId: "sam", name: "Sam De La Faux", countryCode: "ITA", gender: "F" as const },
    { athleteId: "cj", name: "CJ Fictus", countryCode: "GBR", gender: "M" as const },
    { athleteId: "team", name: "Nouvelle Inventis", countryCode: "SWE", team: true },
  ];
  const ask = (
    name: string,
    countryCode: string | null,
    gender: "F" | "M" | "X" = "M",
    known: Parameters<typeof importReport>[1] = catalogue,
  ) => {
    const row = { name, countryCode, seasonBest: null, personalBest: null };
    const [line] = importReport([row], known, gender);
    return line!.status === "ambiguous" ? line!.choices.map((c) => c.athleteId) : line!.status;
  };

  it.each([
    ["INVENTIS Armandus", "SWE", "M", "mondo"],
    ["Armandus Inventis", "SWE", "M", "mondo"],
    ["Inventis Armandus", "SWE", "M", "mondo"],
    ["van FICTIF Johannes", "NED", "M", "jo"],
    ["VAN FICTIF Johannes", "NED", "M", "jo"],
    ["Johannes van Fictif", "NED", "M", "jo"],
    ["TEST-EXEMPLE Amelia", "FRA", "F", "lia"],
    ["DE LA FAUX Samantha Rose", "ITA", "F", "sam"],
    ["FICTUS Chijin", "GBR", "M", "cj"],
    ["DJ Fictus", "GBR", "M", "cj"],
  ] as const)("asks about « %s » (%s), never creates them in silence", (name, country, sex, id) => {
    expect(ask(name, country, sex)).toEqual([id]);
  });

  it("asks too when the list gives no country", () => {
    expect(ask("INVENTIS Armandus", null)).toEqual(["mondo"]);
  });

  it.each([
    ["INVENTIS Armandus", "NOR", "M"],
    ["INVENTIS Armanda", "SWE", "F"],
    ["EXEMPLE Amelia", "BEL", "F"],
    ["MONDO Armandus", "SWE", "M"],
    ["CJ Autrenom", "GBR", "M"],
  ] as const)("creates « %s » (%s, %s): another country, sex or surname", (name, country, sex) => {
    expect(ask(name, country, sex)).toBe("new");
  });

  it("offers the namesake next to a close name, the closest first", () => {
    const close = { athleteId: "close", name: "Armandu Invents", countryCode: "NOR" };
    expect(ask("INVENTIS Armandus", "SWE", "M", [...catalogue, close])).toEqual(["close", "mondo"]);
  });

  it("recognises the other spelling kept for an athlete, without asking again", () => {
    const known = [{ ...catalogue[0]!, variants: ["Armandus Inventis"] }];
    expect(ask("INVENTIS Armandus", "SWE", "M", known)).toBe("matched");
  });

  it.each(["Sørensen Fictif", "O'Brien Fictif"])(
    "recognises « %s » written in plain letters, as the database does (#2945)",
    (name) => {
      const plain = { athleteId: "p", name: name.replace("ø", "o").replace("'", "") };
      expect(ask(name, "NOR", "M", [{ ...plain, countryCode: "NOR" }])).toBe("matched");
      const kept = { athleteId: "p", name: "Autre Nom", variants: [plain.name] };
      expect(ask(name, "NOR", "M", [{ ...kept, countryCode: "NOR" }])).toBe("matched");
    },
  );

  it("asks when the only athlete of that name, or of a close one, is of the other sex (#2945)", () => {
    expect(ask("Lia Test-Exemple", "FRA", "M")).toEqual(["lia"]);
    expect(ask("Lio Test-Exemple", "FRA", "M")).toEqual(["lia"]);
    expect(ask("Lia Test-Exemple", "FRA", "X")).toBe("matched");
  });

  it("still links the exact name when a namesake exists", () => {
    const twin = { athleteId: "twin", name: "Armandus Inventis", countryCode: "SWE" };
    expect(ask("INVENTIS Armandus", "SWE", "M", [...catalogue, twin])).toBe("matched");
  });
});

describe("athleteSlug", () => {
  it("turns a name into a slug without accents", () => {
    expect(athleteSlug("Gémima Joseph")).toBe("gemima-joseph");
    expect(athleteSlug("Sha'Carri  Richardson")).toBe("sha-carri-richardson");
  });
});
