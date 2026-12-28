import { beforeAll, describe, expect, it } from "vitest";

import { parseProgramPdf, type PdfFinal, type PdfSkipped } from "@/domain/program-pdf";
import { createPdfDocumentReader } from "@/infra/pdf/document-reader";

import { CATALOGUE, surname } from "./catalogue";
import { FLAWS, inventMeeting, type Flaw } from "./start-list";
import { startListPdf } from "./start-list-pdf";

const DAY = "2027-06-12";

/** The text the import screen gets from the PDF, line by line. */
async function linesOf(pdf: Uint8Array): Promise<string[]> {
  const lines = await createPdfDocumentReader().pdfLines(pdf, 50);
  if (typeof lines === "string") throw new Error(lines);
  return lines.map((cells) => cells.join(" "));
}

describe("the PDF of the invented meeting, read by the app", () => {
  const meeting = inventMeeting({ day: DAY });
  let lines: string[];
  let read: { finals: PdfFinal[]; skipped: PdfSkipped[] };
  beforeAll(async () => {
    lines = await linesOf(startListPdf(meeting));
    const parsed = parseProgramPdf(lines.join("\n"));
    if ("error" in parsed) throw new Error(parsed.error);
    read = parsed;
  });

  it("holds every race, on several pages with the same header and footer", () => {
    expect(read.finals.length + read.skipped.length).toBe(meeting.races.length);
    const pages = lines.filter((l) => l.includes("Page ")).length;
    expect(pages).toBeGreaterThan(2);
    expect(lines.filter((l) => l.startsWith("Meeting des Deux Phares"))).toHaveLength(pages);
  });

  it("gives each final its time and everybody on its list, across the page breaks", () => {
    const wanted = meeting.races
      .filter((r) => r.round === "")
      .map((r) => [r.time, r.entries.filter((e) => !e.pacer).length + r.teams.length]);
    expect(read.finals.map((f) => [f.time, f.athletes.length])).toEqual(wanted);
  });

  it("keeps the columns of an empty cell apart", () => {
    const line = (name: string) => lines.find((l) => l.includes(name))!;
    const race = meeting.races.find((r) => r.title === "100m Women" && !r.round)!;
    const [noSb, , , nothing] = race.entries.slice(-4);
    expect(line(noSb!.name)).toContain(`${noSb!.pb} ${noSb!.ranking}`);
    expect(line(nothing!.name)).toMatch(new RegExp(`${nothing!.born}$`));
  });
});

describe("the options", () => {
  it("has one flaw per option, each leaving a trace that `without` takes away", () => {
    const all = JSON.stringify(inventMeeting({ day: DAY }));
    for (const flaw of Object.keys(FLAWS) as Flaw[]) {
      expect(JSON.stringify(inventMeeting({ day: DAY, without: [flaw] })), flaw).not.toBe(all);
    }
  });

  it("gives a clean program without any", () => {
    const clean = inventMeeting({ day: DAY, without: Object.keys(FLAWS) as Flaw[] });
    expect(clean.races.every((r) => r.played && r.flaws.length === 0)).toBe(true);
  });
});

it("never gives a surname twice by accident", () => {
  const all = Array.from({ length: 168 }, (_, n) => surname(n));
  expect(new Set(all).size).toBe(168);
  expect(new Set(CATALOGUE.map((a) => a.lastName)).size).toBe(CATALOGUE.length - 1); // the homonyms
});
