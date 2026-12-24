import { describe, expect, it } from "vitest";

import { parseProgramPdf } from "./program-pdf";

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
