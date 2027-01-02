import { describe, expect, it } from "vitest";

import {
  eventDiscipline,
  htmlLines,
  linkMeetingRows,
  nearMatchOf,
  newAthleteOf,
  racesBySeason,
  readMeetingLines,
  readPastedMeeting,
  type CatalogueAthlete,
  type MeetingRow,
} from "./race-history";

// Fictional athletes and meetings, in the shape of the real files (#1264): no real file here.
const catalogue: CatalogueAthlete[] = [
  {
    athleteId: "a1",
    slug: "oblique-sevillane",
    name: "Oblique Sevillane",
    countryCode: "JAM",
    birthDate: "2001-03-16",
  },
  {
    athleteId: "a2",
    slug: "lea-ecolier",
    name: "Léa Écolier",
    countryCode: "FRA",
    birthDate: null,
  },
  {
    athleteId: "a3",
    slug: "kim-lee",
    name: "Kim Lee",
    countryCode: "KOR",
    birthDate: "1999-05-01",
  },
  {
    athleteId: "a4",
    slug: "kim-lee-2",
    name: "Kim Lee",
    countryCode: "USA",
    birthDate: "2002-08-09",
  },
];

const row = (name: string, event = "100m Women", birthDate: string | null = null): MeetingRow => ({
  name,
  event,
  birthDate,
  pb: null,
  sb: null,
});

describe("readPastedMeeting", () => {
  it("reads one athlete per line, the name then the event", () => {
    expect(
      readPastedMeeting("Nom;Épreuve\nOblique Sevillane;100 m\nLéa Écolier\t200 m\n\n"),
    ).toEqual({
      rows: [
        {
          name: "Oblique Sevillane",
          event: "100 m",
          birthDate: null,
          pb: null,
          sb: null,
          countryCode: null,
        },
        {
          name: "Léa Écolier",
          event: "200 m",
          birthDate: null,
          pb: null,
          sb: null,
          countryCode: null,
        },
      ],
    });
  });

  it("reads a pasted name like a name in a file", () => {
    const names = (text: string) => {
      const r = readPastedMeeting(text);
      return "rows" in r ? r.rows.map((x) => x.name) : r.error;
    };
    expect(names("<b>x</b> Evil;100 m\nNom 😀 Emoji;100 m\nLéa Écolier;100 m")).toEqual([
      "Léa Écolier",
    ]);
    expect(names("\u202ELéa Écol\u200Bier;100 m")).toEqual(["Léa Écolier"]);
    expect(names("Ｌéa Écolier;100 m")).toEqual(["Léa Écolier"]);
    expect(names("L\u0435a Écolier;100 m")).toBe("MEETING_EMPTY");
    expect(names("Анна Иванова;100 m")).toEqual(["Анна Иванова"]);
  });

  it("refuses an empty paste and one too long", () => {
    expect(readPastedMeeting(" \n ")).toEqual({ error: "MEETING_EMPTY" });
    expect(readPastedMeeting("a\n".repeat(3001))).toEqual({ error: "MEETING_TOO_LONG" });
    expect(readPastedMeeting("x".repeat(200_001))).toEqual({ error: "MEETING_TOO_LONG" });
  });
});

describe("readMeetingLines on a timing PDF", () => {
  // Lines as the PDF reader gives them: one cell per text item.
  const startList = [
    ["Fictive Diamond League 2026"],
    ["100m Women"],
    ["Lane", "Bib", "Name", "Nat", "Date of Birth", "PB", "SB"],
    ["4", "512", "SEVILLANE Oblique", "JAM", "16 MAR 2001", "10.82", "10.95"],
    ["5", "513", "ECOLIER", "Léa", "FRA", "02 JAN 2000", "11.10", "11.31"],
    ["4x100m Relay Women"],
    ["1", "JAM", "Jamaica"],
    ["SEVILLANE Oblique", "JAM"],
    ["Long Jump Men"],
    ["1", "LEE Kim", "KOR", "01 MAY 1999", "8.12", "8.01"],
  ];

  it("reads the athletes by event, skips the relays, and keeps the date of birth", () => {
    const rows = readMeetingLines(startList);

    expect(rows.map((r) => [r.name, r.event, r.birthDate])).toEqual([
      ["SEVILLANE Oblique", "100m Women", "2001-03-16"],
      ["ECOLIER Léa", "100m Women", "2000-01-02"],
      ["LEE Kim", "Long Jump Men", "1999-05-01"],
    ]);
  });

  it("reads the PB and SB of a start list in the order of the header", () => {
    const [first] = readMeetingLines(startList);

    expect([first!.pb, first!.sb]).toEqual(["10.82", "10.95"]);
  });

  it("drops a withdrawal from the results", () => {
    const rows = readMeetingLines([
      ["200m Men"],
      ["1", "LEE Kim", "KOR", "19.95"],
      ["", "ABSENT Paul", "FRA", "DNS"],
    ]);

    expect(rows.map((r) => r.name)).toEqual(["LEE Kim"]);
  });
});

describe("htmlLines on a saved results page", () => {
  const page = `<!doctype html><html><head><title>x</title><script>alert("never")</script></head>
    <body><h2>Women's 100 Metres</h2><table><thead><tr><th>Place</th><th>Name</th><th>DOB</th>
    <th>Nat</th><th>Mark</th></tr></thead><tbody>
    <tr><td>1</td><td><a href="/x">Oblique SEVILLANE</a></td><td>16 MAR 2001</td><td>JAM</td><td>10.91</td></tr>
    <tr><td>DQ</td><td>L&eacute;a &Eacute;COLIER</td><td>&nbsp;</td><td>FRA</td><td>DQ</td></tr>
    </tbody></table><!-- <tr><td>Hidden NAME</td></tr> --></body></html>`;

  it("gives a line of cells per table row, without scripts nor comments", () => {
    const lines = htmlLines(page);

    expect(lines).toContainEqual(["Women's 100 Metres"]);
    expect(lines).toContainEqual(["1", "Oblique SEVILLANE", "16 MAR 2001", "JAM", "10.91"]);
    expect(lines.flat().join(" ")).not.toMatch(/alert|Hidden/);
  });

  it("reads the athletes of the page, a disqualified one included", () => {
    const rows = readMeetingLines(htmlLines(page));

    expect(rows.map((r) => [r.name, r.event, r.birthDate])).toEqual([
      ["Oblique SEVILLANE", "Women's 100 Metres", "2001-03-16"],
      ["Léa ÉCOLIER", "Women's 100 Metres", null],
    ]);
  });
});

describe("linkMeetingRows", () => {
  it("links a name in any word order, without accents nor case", () => {
    const lines = linkMeetingRows([row("SEVILLANE Oblique"), row("Lea ECOLIER")], catalogue);

    expect(lines.map((l) => l.status === "linked" && l.athlete.athleteId)).toEqual(["a1", "a2"]);
  });

  it("tells two athletes of the same name apart by the date of birth", () => {
    const [line] = linkMeetingRows([row("LEE Kim", "Long Jump", "2002-08-09")], catalogue);

    expect(line!.status === "linked" && line!.athlete.athleteId).toBe("a4");
  });

  it("leaves two athletes of the same name unknown without a date, with both suggested", () => {
    const [line] = linkMeetingRows([row("LEE Kim")], catalogue);

    expect(line!.status).toBe("unknown");
    expect(line!.status === "unknown" && line!.suggestions.map((a) => a.athleteId)).toEqual([
      "a3",
      "a4",
    ]);
  });

  it("lists an unknown name with the close names of the catalogue", () => {
    const [line] = linkMeetingRows([row("SEVILANE Oblique")], catalogue);

    expect(line!.status === "unknown" && line!.suggestions.map((a) => a.athleteId)).toEqual(["a1"]);
  });

  it("suggests the same surname of the same country and sex under another first name (#2924)", () => {
    const known = [
      {
        athleteId: "mondo",
        slug: "mondo-inventis",
        name: "Mondo Inventis",
        countryCode: "SWE",
        birthDate: "1999-11-10",
        gender: "M" as const,
      },
    ];
    const near = (event: string, countryCode: string, birthDate: string | null = null) => {
      const read = { ...row("INVENTIS Armandus", event, birthDate), countryCode };
      return nearMatchOf(linkMeetingRows([read], known)[0]!)?.athleteId ?? null;
    };

    expect(near("100m Men", "SWE")).toBe("mondo");
    expect(near("100m Men", "SWE", "1999-11-10")).toBe("mondo");
    expect(near("100m Women", "SWE")).toBeNull();
    expect(near("100m Men", "NOR")).toBeNull();
    expect(near("100m Men", "SWE", "2004-01-01")).toBeNull();
  });

  it("counts an athlete of several events once, with each event", () => {
    const lines = linkMeetingRows(
      [row("SEVILLANE Oblique", "100m Women"), row("Oblique Sevillane", "200m Women")],
      catalogue,
    );

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ events: ["100m Women", "200m Women"], lines: 2 });
  });
});

describe("a man and a woman of the same name in a meeting (#3343)", () => {
  const person = (athleteId: string, gender: "F" | "M", name = "Camille Homo") => ({
    athleteId,
    slug: athleteId,
    name,
    countryCode: "FRA",
    birthDate: null,
    gender,
  });
  const read = (event: string, name = "HOMO Camille") => ({
    ...row(name, event),
    countryCode: "FRA",
  });
  const both = [read("100m Men"), read("100m Women")];

  it("links each to their own race", () => {
    const lines = linkMeetingRows(both, [person("w", "F"), person("m", "M")]);

    expect(lines.map((l) => [l.status === "linked" && l.athlete.athleteId, l.events])).toEqual([
      ["m", ["100m Men"]],
      ["w", ["100m Women"]],
    ]);
  });

  it("reads two people to create when the catalogue has neither", () => {
    const lines = linkMeetingRows(both, []);

    expect(lines.map(newAthleteOf)).toMatchObject([{ gender: "M" }, { gender: "F" }]);
  });

  it("asks before linking the only one of the catalogue, of the other sex, and can create", () => {
    const [man, woman] = linkMeetingRows(both, [person("w", "F")]);

    expect(woman).toMatchObject({ status: "linked", athlete: { athleteId: "w" } });
    expect(nearMatchOf(man!)?.athleteId).toBe("w");
    expect(newAthleteOf(man!)).toMatchObject({ gender: "M" });
  });

  it("never offers the other sex when two athletes of the right one share the name", () => {
    const [man] = linkMeetingRows(
      [read("100m Men")],
      [person("m1", "M"), person("m2", "M"), person("w", "F")],
    );

    expect(man!.status === "unknown" && man!.suggestions.map((a) => a.athleteId)).toEqual([
      "m1",
      "m2",
    ]);
    expect(nearMatchOf(man!)).toBeNull();
    expect(newAthleteOf(man!)).toBe("duplicate");
  });

  it("keeps one person for an event whose title gives no sex", () => {
    const lines = linkMeetingRows([read("Long Jump"), read("100m Women")], []);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ events: ["Long Jump", "100m Women"], lines: 2 });
    expect(newAthleteOf(lines[0]!)).toMatchObject({ gender: "F" });
  });

  it("leaves that event to the admin when the meeting has both", () => {
    const lines = linkMeetingRows(
      [...both, read("Long Jump")],
      [person("w", "F"), person("m", "M")],
    );

    expect(lines.map((l) => l.status)).toEqual(["linked", "linked", "unknown"]);
  });
});

describe("a wheelchair race in a results page", () => {
  it("starts its own event even when its title reads like a name or gives no distance", () => {
    const events = (title: string) =>
      readMeetingLines([
        ["100m Women"],
        ["1", "ALPHA Lea", "FRA"],
        [title],
        ["1", "BETA Zoe", "FRA"],
      ]).map((r) => r.event);
    expect(events("100m Women WHEELCHAIR")).toEqual(["100m Women", "100m Women WHEELCHAIR"]);
    expect(events("Wheelchair Race Women")).toEqual(["100m Women", "Wheelchair Race Women"]);
  });

  it.each(["T54 Women", "Handisport Femmes", "HANDISPORT Femmes", "Para Women Final", "F 41"])(
    "starts its own event under the heading « %s », which gives no distance (#2927)",
    (title) => {
      const rows = readMeetingLines([
        ["100m Women"],
        ["1", "ALPHA Lea", "FRA"],
        [title],
        ["1", "BETA Zoe", "FRA"],
      ]);
      expect(rows.map((r) => [r.name, r.event])).toEqual([
        ["ALPHA Lea", "100m Women"],
        ["BETA Zoe", title],
      ]);
    },
  );

  it.each(["Final", "Women", "–"])("keeps the event above a line that only says « %s »", (line) => {
    const rows = readMeetingLines([["100m Women"], [line], ["1", "ALPHA Lea", "FRA"]]);
    expect(rows.map((r) => r.event)).toEqual(["100m Women"]);
  });

  it("keeps an athlete whose name or line holds a para word in the race they ran", () => {
    const rows = readMeetingLines([
      ["100m Women"],
      ["1", "BLIND Lea", "FRA"],
      ["Open Handisport de Ville Exemple, page 2"],
      ["2", "zoe beta", "T54"],
      ["3", "PARA Zoe", "FRA"],
    ]);
    expect(rows.map((r) => [r.name, r.event])).toEqual([
      ["BLIND Lea", "100m Women"],
      ["PARA Zoe", "100m Women"],
    ]);
  });
});

describe("eventDiscipline", () => {
  it("names the discipline of the app an event title reads", () => {
    expect(eventDiscipline("100m Women")).toBe("100 m");
    expect(eventDiscipline("Women's 100 Metres Hurdles")).toBe("100 m haies");
    expect(eventDiscipline("60m Hurdles Women")).toBe("60 m haies");
    expect(eventDiscipline("10,000 Metres Men")).toBe("10 000 m");
    expect(eventDiscipline("3000m Steeplechase")).toBe("3000 m steeple");
    expect(eventDiscipline("Pole Vault Men")).toBe("Saut à la perche");
    expect(eventDiscipline("Triple Jump")).toBe("Triple saut");
    expect(eventDiscipline("4x100m Relay")).toBeNull();
    expect(eventDiscipline("Mass race")).toBeNull();
  });

  it.each([
    "1500m Wheelchair",
    "Men's Wheelchair 1500m",
    "100m T54",
    "100m T53/54 Women",
    "100 m T 12",
    "Shot Put F41",
    "Para 400m",
    "Long Jump Para-Athletics",
    "Paralympic 200m",
    "1500 m fauteuil",
    "100 m handisport",
    "100m Frame Running",
    "100m Ambulatory",
  ])("never reads the para event « %s » as the ordinary discipline", (title) => {
    expect(eventDiscipline(title)).toBeNull();
  });

  it("still reads an ordinary title with a sex letter, an age or a time", () => {
    expect(eventDiscipline("100m F 20:15")).toBe("100 m");
    expect(eventDiscipline("Shot Put U20 F")).toBe("Lancer du poids");
    expect(eventDiscipline("100m Parade Women")).toBe("100 m");
  });
});

describe("racesBySeason", () => {
  it("adds the meetings, the game and the correction, by season and level", () => {
    const [latest, older] = racesBySeason([
      { season: 2026, level: "diamond_league", history: 3, game: 0, adjustment: 1 },
      { season: 2026, level: "france_elite", history: 1, game: 0, adjustment: 0 },
      { season: 2027, level: "championship", history: 0, game: 2, adjustment: -5 },
    ]);

    expect(latest).toMatchObject({ season: 2027, total: 0 });
    expect(latest!.byLevel.championship).toEqual({ counted: 2, adjustment: -5, total: 0 });
    expect(older).toMatchObject({ season: 2026, total: 5 });
    expect(older!.byLevel.diamond_league).toEqual({ counted: 3, adjustment: 1, total: 4 });
    expect(older!.byLevel.tour_gold.total).toBe(0);
  });
});
