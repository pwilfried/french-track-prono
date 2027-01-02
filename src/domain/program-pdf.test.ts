import { describe, expect, it } from "vitest";

import { wantedName } from "./program-match";
import { parseProgramPdf, readEventTitle } from "./program-pdf";
import type { PdfCell } from "./start-list-marks";

// An invented start list that mixes heats, a semi-final and finals.
const PDF = `Meeting Exemple 2027 - Start lists
Men's 800m Heat 1
Start Time: 18:10
1 2-1 ALPHA Bruno FRA 11 MAY 2002 1:45.20
Women's 100m Final
Start Time: 20:35
1 DUPONT Alice FRA 03 JAN 1999 10.95
2 LERNER Maria ITA 14 APR 2001 11.02
3 PACER Jean (PM) USA 02 FEB 1995 -
Men's Javelin Throw 600g
Start Time: 21:05
1 TESTER Paul FIN 05 MAR 1997 82.10
Men's 400m Semi-final 2
1 OMEGA Luc BEL 01 JUL 2000 45.10
Women's 200m Round
1 NOMAD Eve GBR 09 SEP 2002 22.80
Men's 800m Final
Start Time: 20:50
1 3-1 ALPHA Bruno FRA 11 MAY 2002 1:45.20
2 SIGMA Tom KEN 12 DEC 1999 1:43.90`;

describe("parseProgramPdf", () => {
  it("keeps finals only and lists the heats and semi-finals left out", () => {
    const result = parseProgramPdf(PDF);
    if ("error" in result) throw new Error(result.error);
    expect(result.finals.map((f) => [f.gender, f.discipline, f.time])).toEqual([
      ["F", "100m", "20:35"],
      ["M", "Javelin Throw", "21:05"],
      ["M", "800m", "20:50"],
    ]);
    expect(result.skipped.map((s) => [s.discipline, s.reason])).toEqual([
      ["800m", "NOT_A_FINAL"],
      ["400m", "NOT_A_FINAL"],
      ["200m", "UNREADABLE_ROUND"],
    ]);
  });

  it("does not create athletes that only appear in a heat", () => {
    const result = parseProgramPdf(PDF);
    if ("error" in result) throw new Error(result.error);
    const names = result.finals.flatMap((f) => f.athletes.map((a) => a.name));
    expect(names).not.toContain("OMEGA Luc");
    expect(names).toContain("SIGMA Tom");
  });

  it("sets pace makers apart from the entries", () => {
    const result = parseProgramPdf(PDF);
    if ("error" in result) throw new Error(result.error);
    const hundred = result.finals[0]!;
    expect(hundred.athletes.map((a) => a.name)).toEqual(["DUPONT Alice", "LERNER Maria"]);
    expect(hundred.pacers).toEqual([{ name: "PACER Jean", countryCode: "USA" }]);
  });

  it("reads shared lanes and a final with no round written", () => {
    const result = parseProgramPdf(PDF);
    if ("error" in result) throw new Error(result.error);
    expect(result.finals[2]!.athletes[0]).toEqual({ name: "ALPHA Bruno", countryCode: "FRA" });
    expect(result.finals[1]!.athletes).toHaveLength(1);
  });

  it("refuses a PDF with no text, such as a scan", () => {
    expect(parseProgramPdf("  \n 1 \n")).toEqual({ error: "PDF_NO_TEXT" });
  });

  it("refuses a text with no event", () => {
    expect(parseProgramPdf("Nothing here that looks like a start list at all")).toEqual({
      error: "PDF_NO_EVENT",
    });
  });
});

// The real layout of a Diamond League start list, invented names (issue #2057).
const REAL = `Meeting Exemple League
Stade Exemple - Ville (FRA)
28th June 2027
Start lists
100m Men
C Start Time: 15:30
World
Lane Name Nat Date of Birth Sport Class PB SB
Ranking
1 DUPONT Victor FRA 2004 10.47 10.72 929
2 van den TEST Bram NED 3 JUL 2003 10.40 902
100m Men
Start Time: 15:45
1 ZETA Noah USA 1 JAN 2000 10.00 10.10 1
110m Hurdles Men
Heat 1 Start Time: 16:55
World
Lane Name Nat Date of Birth Sport Class PB SB
Ranking
1 MARTIN-TEST Jean FRA 27 APR 1996 13.40 13.52 200
4x100m Relay Mixed
Start Time: 17:41
World
Lane Nat Nation Sport Class NR SB
Ranking
2 FRA France U23
1 - DUPONT V (2004) 2 - EXEMPLE L
3 - TESTER D 4 - LERNER N (21 DEC 2005)
3 FRA France
1 - ALPHA A 2 - BETA B
400m Men Para
Start Time: 18:03
Lane Name Nat born Sport Class PB SB
3 PACE SOFIA FRA
Shot Put Women
Start Time: 18:05
Order Name Nat Date of Birth Sport Class PB SB
1 OMEGA Lea BEL 6 OCT 1998 18.10 18.02 42
Website: exemple.com Page 1 of 11
printed at SAT 27 JUN 2027 19:39
Meeting Exemple League
800m Men
Start Time: 18:45
World
Lane Name Nat Date of Birth Sport Class PB SB
Ranking
4-1 ALPHA Bruno FRA 22 FEB 1999 1:42.43 1:43.83 11
8-1 SIGMA Patryk (PM) POL 6 OCT 1998 1:44.16 1:45.87 42
Legend
PM Pacemaker`;

describe("parseProgramPdf on the real layout", () => {
  const read = () => {
    const result = parseProgramPdf(REAL);
    if ("error" in result) throw new Error(result.error);
    return result;
  };

  it("reads the sex after the discipline and the round before Start Time", () => {
    const { finals, skipped } = read();
    expect(finals.map((f) => [f.gender, f.discipline, f.time])).toEqual([
      ["M", "100m", "15:45"],
      ["X", "4x100m Relay", "17:41"],
      ["M", "400m Para", "18:03"],
      ["F", "Shot Put", "18:05"],
      ["M", "800m", "18:45"],
    ]);
    expect(skipped.map((s) => [s.discipline, s.round, s.reason])).toEqual([
      ["100m", "C", "NOT_A_FINAL"],
      ["110m Hurdles", "Heat 1", "NOT_A_FINAL"],
    ]);
  });

  it("never enters the athletes of a side race or a heat", () => {
    const names = read().finals.flatMap((f) => f.athletes.map((a) => a.name));
    expect(names).not.toContain("DUPONT Victor");
    expect(names).not.toContain("MARTIN-TEST Jean");
  });

  it("reads one team per line of a relay, never the relayers", () => {
    const relay = read().finals[1]!;
    expect(relay.athletes).toEqual([
      { name: "France U23", countryCode: "FRA" },
      { name: "France", countryCode: "FRA" },
    ]);
    expect(relay.sameCountryTeams).toEqual(["FRA"]);
  });

  it("sets a (PM) apart but keeps an athlete named PACE", () => {
    const { finals } = read();
    expect(finals[4]!.pacers).toEqual([{ name: "SIGMA Patryk", countryCode: "POL" }]);
    expect(finals[4]!.athletes.map((a) => a.name)).toEqual(["ALPHA Bruno"]);
    expect(finals[2]!.pacers).toEqual([]);
    expect(finals[2]!.athletes.map((a) => a.name)).toEqual(["PACE SOFIA"]);
  });

  it("ignores page footers and does not cut the event at a page header", () => {
    const { finals } = read();
    expect(finals).toHaveLength(5);
    expect(finals[3]!.athletes).toEqual([
      { name: "OMEGA Lea", countryCode: "BEL", personalBest: "18.10", seasonBest: "18.02" },
    ]);
  });

  it("reads a title written twice on the same line once", () => {
    const text = [
      "Meeting Exemple League",
      "800m Men 800m Men",
      "Start Time: 18:45",
      "Lane Name Nat Date of Birth Sport Class PB SB",
      "4-1 ALPHA Bruno FRA 22 FEB 1999 1:42.43 1:43.83 11",
      "Pole Vault Women Pole Vault Women",
      "Start Time: 19:10",
      "1 OMEGA Lea BEL 6 OCT 1998 4.80 4.75 42",
    ].join("\n");
    const parsed = parseProgramPdf(text);
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.finals.map((f) => [f.discipline, f.gender])).toEqual([
      ["800m", "M"],
      ["Pole Vault", "F"],
    ]);
  });
});

describe("a para event whose category follows the sex", () => {
  it.each(["T54", "Wheelchair", "Wheelchair T53/54", "Para"])(
    "opens its own block for « 1500m Men %s », never adding its athletes to the race above",
    (category) => {
      const read = parseProgramPdf(
        `Meeting Exemple League\n800m Men\nStart Time: 18:45\n1 ALPHA Bruno FRA\n1500m Men ${category}\nStart Time: 19:00\n1 BETA Zed BEL`,
      );
      if ("error" in read) throw new Error(read.error);
      expect(read.finals.map((f) => [f.discipline, f.athletes.map((a) => a.name)])).toEqual([
        ["800m", ["ALPHA Bruno"]],
        [`1500m ${category}`, ["BETA Zed"]],
      ]);
    },
  );
});

/** One line of cells, each at its place: « x:text ». */
const at = (...cells: [number, string][]): PdfCell[] =>
  cells.map(([x, text]) => ({ x, width: text.length * 5, text }));

describe("the PB and SB of a start list (#2921)", () => {
  const TITLE = ["Meeting Exemple League", "100m Men", "Start Time: 15:30"];
  const read = (source: string | PdfCell[][]) => {
    const parsed = parseProgramPdf(source);
    if ("error" in parsed) throw new Error(parsed.error);
    return parsed.finals[0]!.athletes.map((a) => [a.personalBest ?? null, a.seasonBest ?? null]);
  };
  const HEADER = "Lane Name Nat Date of Birth Sport Class PB SB";
  const text = (line: string, header = HEADER) => read([...TITLE, header, line].join("\n"))[0];

  it("reads them in the order of the header, after any date of birth", () => {
    expect(text("1 DUPONT Victor FRA 2004 10.47 10.72 929")).toEqual(["10.47", "10.72"]);
    expect(text("1 DUPONT Victor FRA 3 JUL 2003 10.47 10.72")).toEqual(["10.47", "10.72"]);
    expect(text("1 DUPONT Victor FRA 10.72 10.47 9", "Lane Name Nat SB PB")).toEqual([
      "10.47",
      "10.72",
    ]);
    expect(text("1 DUPONT Victor FRA 2004 8125 8050 12")).toEqual(["8125", "8050"]);
    expect(text("1 DUPONT Victor FRA 2004 - 10.72 12")).toEqual([null, "10.72"]);
  });

  it("reads them after the country, whatever three capitals the surname holds (#3082)", () => {
    expect(text("1 VAN DER TESTEN Lise LUX 2004 10.47 10.72 929")).toEqual(["10.47", "10.72"]);
    expect(text("1 EL MAR Zed ESP 12 MAR 1999 10.47 10.72")).toEqual(["10.47", "10.72"]);
    expect(text("1 TESTER Lise QQQ 12 MAR 1999 10.47 10.72")).toEqual(["10.47", "10.72"]);
  });

  it("never guesses which column is empty in a text without columns", () => {
    expect(text("1 DUPONT Victor FRA 2004 10.47 929")).toEqual([null, null]);
    expect(text("1 DUPONT Victor FRA 2004 8125 12")).toEqual([null, null]);
    expect(text("1 DUPONT Victor FRA 2004 929")).toEqual([null, null]);
    expect(text("1 DUPONT Victor FRA 2004 10.47 10.72 929 12")).toEqual([null, null]);
    expect(text("1 DUPONT Victor FRA 2004 10.47 10.72 929", "Lane Name Nat")).toEqual([null, null]);
  });

  it("reads on after the header printed again on the next page", () => {
    const rows = read(
      [...TITLE, HEADER, "1 A Bo FRA 10.47 10.72", HEADER, "2 B Cy FRA 10.50 10.80"].join("\n"),
    );
    expect(rows).toEqual([
      ["10.47", "10.72"],
      ["10.50", "10.80"],
    ]);
  });

  it("never reads an event under the columns of the one before", () => {
    const parsed = parseProgramPdf(
      [...TITLE, HEADER, "1 A Bo FRA 10.47 10.72", "200m Men", "2 B Cy FRA 20.50 20.80"].join("\n"),
    );
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.finals[1]!.athletes).toEqual([{ name: "B Cy", countryCode: "FRA" }]);
  });

  const cells = (...lines: PdfCell[][]) =>
    read([
      ...TITLE.map((line) => at([40, line])),
      at([450, "World"]),
      at(
        [40, "Lane"],
        [80, "Name"],
        [200, "Nat"],
        [240, "Date of Birth"],
        [350, "PB"],
        [400, "SB"],
      ),
      at([450, "Ranking"]),
      ...lines,
    ]);
  const athlete = (...marks: [number, string][]) =>
    at([40, "1"], [80, "DUPONT Victor"], [200, "FRA"], [240, "3 JUL 2003"], ...marks);

  it("reads each mark under its own column of a PDF: an empty cell shifts nothing", () => {
    expect(
      cells(
        athlete([345, "10.47"], [395, "10.72"], [455, "929"]),
        athlete([345, "10.47"], [455, "929"]),
        athlete([395, "10.72"], [455, "929"]),
        athlete([455, "929"]),
        athlete([395, "8050"], [455, "1234"]),
      ),
    ).toEqual([
      ["10.47", "10.72"],
      ["10.47", null],
      [null, "10.72"],
      [null, null],
      [null, "8050"],
    ]);
  });

  it("reads the columns of a PDF whose header is a single piece of text", () => {
    const header: PdfCell = {
      x: 40,
      width: 300,
      text: "Lane Name Nat                 PB        SB",
    };
    const rows = read([
      ...TITLE.map((line) => at([40, line])),
      [header],
      at([40, "1"], [60, "DUPONT Victor"], [130, "FRA"], [325, "10.72"]),
    ]);
    expect(rows).toEqual([[null, "10.72"]]);
  });

  it("gives up on two marks under one column", () => {
    expect(cells(athlete([385, "10.47"], [405, "10.72"]))).toEqual([[null, null]]);
  });
});

describe("a title followed by words the app does not know (#2921)", () => {
  it("is listed as left out, and its lines never join the event above", () => {
    const parsed = parseProgramPdf(
      [
        "Meeting Exemple League",
        "4x100m Relay Women",
        "Start Time: 16:00",
        "1 FRA France",
        "4x100m Relay Mixed Club Connect",
        "Start Time: 16:20",
        "1 BEL Belgium",
        "100m Men",
        "Start Time: 17:00",
        "1 ALPHA Bruno FRA",
      ].join("\n"),
    );
    if ("error" in parsed) throw new Error(parsed.error);
    expect(parsed.finals.map((f) => [f.discipline, f.time, f.athletes.length])).toEqual([
      ["4x100m Relay", "16:00", 1],
      ["100m", "17:00", 1],
    ]);
    expect(parsed.skipped).toEqual([
      { discipline: "4x100m Relay", gender: "X", reason: "UNKNOWN_TITLE", round: "Club Connect" },
    ]);
  });

  it("is not seen in a sentence, which does not cut the event being read", () => {
    const parsed = parseProgramPdf(
      "Meeting Exemple\n800m Men\n1 ALPHA Bruno FRA\nThe 1500m Men start is at seven\n2 BETA Zed BEL",
    );
    expect(parsed).toMatchObject({ skipped: [], finals: [{ athletes: [{}, {}] }] });
  });

  it("is not seen in a sentence that only holds « men »", () => {
    const parsed = parseProgramPdf(
      "Welcome to the best men of the world\n100m Men\nStart Time: 17:00\n1 ALPHA Bruno FRA",
    );
    expect(parsed).toMatchObject({
      skipped: [],
      finals: [{ athletes: [{ name: "ALPHA Bruno" }] }],
    });
  });
});

describe("the country of an athlete line (#3082)", () => {
  const athleteOf = (line: string) => {
    const read = parseProgramPdf(`Meeting Exemple League\n100m Women\nStart Time: 18:45\n${line}`);
    if ("error" in read) throw new Error(read.error);
    return read.finals[0]!.athletes[0];
  };

  it.each([
    ["4 VAN DER TESTEN Lise LUX 11.05", "VAN DER TESTEN Lise", "LUX"],
    ["2 ABCI ALI Zed NED 13:15.00", "ABCI ALI Zed", "NED"],
    ["4 VAN DER TESTEN LISE LUX", "VAN DER TESTEN LISE", "LUX"],
    // A word of the surname that is a country code too (Benin, Morocco).
    ["3 Zed BEN TESTER TUN 3:31.20", "Zed BEN TESTER", "TUN"],
    ["3 EL MAR Zed ESP 12 MAR 1999 3:31.20", "EL MAR Zed", "ESP"],
  ])("reads « %s » whole", (line, name, countryCode) => {
    expect(athleteOf(line)).toEqual({ name, countryCode });
  });

  it.each([
    ["1 TESTER Lise FRA MAR 11 1999 11.05", "FRA"],
    ["1 TESTER Lise FRA Q DNS", "FRA"],
    // Not a country we know: kept as written, a point to settle, never Morocco.
    ["1 TESTER Lise QQQ 12 MAR 1999 11.05", "QQQ"],
    ["1 VAN DER TESTEN Lise QQQ 11.05", "QQQ"],
  ])("never takes a word after the country of « %s » for it", (line, countryCode) => {
    expect(athleteOf(line)?.countryCode).toBe(countryCode);
  });
});

describe("the days and the city a start list prints (#3056, #2984)", () => {
  const read = (text: string) => {
    const result = parseProgramPdf(text);
    if ("error" in result) throw new Error(result.error);
    return result;
  };

  it("reads the day and the city of the heading, never a birth date or the print date", () => {
    const { heading, finals } = read(REAL);
    expect(heading).toEqual({
      days: [{ from: "2027-06-28", to: "2027-06-28" }],
      city: "Ville",
    });
    expect(finals.every((f) => f.day === "2027-06-28")).toBe(true);
  });

  it("gives each final the day printed last above it", () => {
    const { heading, finals } = read(`Championnats Exemple
7-8 January 2027
Thursday 7 January 2027
Men's 800m Final
Start Time: 20:50
1 SIGMA Tom KEN 12 DEC 1999 1:43.90
Friday 8 January 2027
4x100m Relay Women
Start Time: 19:20
1 FRA France
1 - ALPHA A 2 - BETA B
LERNER N (21 DEC 2005)
100m Women
Start Time: 20:00
1 DUPONT Alice FRA 03 JAN 1999 10.95`);
    expect(finals.map((f) => f.day)).toEqual(["2027-01-07", "2027-01-08", "2027-01-08"]);
    expect(heading.days).toEqual([
      { from: "2027-01-07", to: "2027-01-08" },
      { from: "2027-01-07", to: "2027-01-07" },
      { from: "2027-01-08", to: "2027-01-08" },
    ]);
  });

  it("never takes the date of a line about one sex for the day of the program", () => {
    const { heading } = read(`${PDF}\nWomen's entries closed on 01 JAN 2027`);
    expect(heading.days).toEqual([]);
  });

  it("gives no day to a final when the PDF prints none", () => {
    const { heading, finals } = read(PDF);
    expect(heading).toEqual({ days: [], city: null });
    expect(finals[0]!.day).toBeUndefined();
  });
});

describe("a title with words after the sex (#2927, #2982)", () => {
  const read = (title: string, start = "Start Time: 19:00") => {
    const parsed = parseProgramPdf(
      `Meeting Exemple League\n800m Men\nStart Time: 18:45\n1 ALPHA Bruno FRA\n${title}\n${start}\n1 BETA Zed BEL`,
    );
    if ("error" in parsed) throw new Error(parsed.error);
    return {
      finals: parsed.finals.map((f) => [f.discipline, f.time, f.athletes.map((a) => a.name)]),
      skipped: parsed.skipped.map((s) => [s.discipline, s.round]),
    };
  };
  const above = ["800m", "18:45", ["ALPHA Bruno"]];

  it.each([
    ["1500m Men Wheelchair Final", "1500m Wheelchair"],
    ["1500m Men T. 54", "1500m T. 54"],
    ["Shot Put Men F 41", "Shot Put F 41"],
    ["1500m Men U18", "1500m U18"],
    ["1500m Men (U20) Final", "1500m (U20)"],
    ["1500m Men U20 T54", "1500m U20 T54"],
    ["1500m Men Wheelchair Final A", "1500m Wheelchair Final A"],
    ["1500m Men Final", "1500m"],
  ])("opens its own block for « %s »", (title, discipline) => {
    expect(read(title)).toEqual({
      finals: [above, [discipline, "19:00", ["BETA Zed"]]],
      skipped: [],
    });
  });

  // The athletes of these races joined the final above, silently (#3341).
  it.each([
    ["Boys' 1500m Final", "1500m Boys"],
    ["Boys’ 1500m Final", "1500m Boys"],
    ["Girls 1500m", "1500m Girls"],
    ["1500m Boys", "1500m Boys"],
    ["1500m Girls Final", "1500m Girls"],
    ["1500m Girls U18", "1500m Girls U18"],
    ["U18 Girls 1500m", "1500m U18 Girls"],
    ["U20 Men's 1500m Final", "1500m U20"],
    ["Junior Women 1500m", "1500m Junior"],
    ["Masters Men 1500m", "1500m Masters"],
    ["100m U.20 Men", "100m U.20"],
    ["100m Men U.20", "100m U.20"],
  ])("opens the block of an age category for « %s »", (title, discipline) => {
    const { finals, skipped } = read(title);
    expect(skipped).toEqual([]);
    expect(finals).toEqual([above, [discipline, "19:00", ["BETA Zed"]]]);
    expect(wantedName({ discipline: finals[1]![0] as string, gender: "M", relay: false })).toBe(
      discipline,
    );
  });

  it.each([
    ["Pentathlon Women - 800m", "Pentathlon", "- 800m"],
    ["Heptathlon Men - 60m Hurdles Heat 1", "Heptathlon", "- 60m Hurdles Heat 1"],
    ["1500m Boys Club Connect", "1500m Boys", "Club Connect"],
  ])("names « %s » among the events left out", (title, discipline, round) => {
    expect(read(title)).toEqual({ finals: [above], skipped: [[discipline, round]] });
  });

  it.each(["Girls and boys are welcome", "Under 18 girls enter free", "Beach Boys"])(
    "does not take « %s » for a title",
    (line) => {
      expect(read(line)).toEqual({
        finals: [["800m", "18:45", ["ALPHA Bruno", "BETA Zed"]]],
        skipped: [],
      });
    },
  );

  it("reads the same title in the results of an evening", () => {
    expect(readEventTitle("Boys' 1500m Final")).toEqual({
      discipline: "1500m Boys",
      gender: "M",
      round: "Final",
      roundPending: false,
    });
    expect(readEventTitle("U18 Girls 1500m")).toMatchObject({ gender: "F" });
  });

  it("leaves out a heat written after the category, with its athletes", () => {
    expect(read("1500m Men Wheelchair Heat 1")).toEqual({
      finals: [above],
      skipped: [["1500m Wheelchair", "Heat 1"]],
    });
  });

  it("still reads the round on the line after a youth title", () => {
    expect(read("1500m Men U18", "Heat 2 Start Time: 19:00")).toEqual({
      finals: [above],
      skipped: [["1500m U18", "Heat 2"]],
    });
  });

  it("waits for a round on the next line only when the title gives none", () => {
    expect(readEventTitle("1500m Men U18 Final")).toMatchObject({
      round: "Final",
      roundPending: false,
    });
    expect(readEventTitle("1500m Men U18")).toMatchObject({ round: null, roundPending: true });
  });

  it("does not take a sentence for a title", () => {
    expect(read("The 1500m Men para race is at seven").finals).toHaveLength(1);
  });
});
