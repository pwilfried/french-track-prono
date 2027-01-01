import { describe, expect, it } from "vitest";

import type { DocumentReader } from "@/application/race-history";

/** A reader, and how it gets the bytes of a PDF of these pages (lines of cells). */
export type DocumentWorld = { reader: DocumentReader; pdf: (pages: string[][][]) => Uint8Array };

/** Contract of the DocumentReader port (#1264), run against the fake AND unpdf. */
export function documentReaderContract(name: string, world: () => DocumentWorld) {
  describe(`DocumentReader contract: ${name}`, () => {
    it("gives the lines of a PDF, each as its cells, page after page", async () => {
      const w = world();
      const bytes = w.pdf([
        [["100m Women"], ["4", "SEVILLANE Oblique", "JAM", "10.82"]],
        [["Long Jump Men"]],
      ]);

      expect(await w.reader.pdfLines(bytes, 50)).toEqual([
        ["100m Women"],
        ["4", "SEVILLANE Oblique", "JAM", "10.82"],
        ["Long Jump Men"],
      ]);
    });

    it("gives each cell its place: an empty one shifts nothing (#2921)", async () => {
      const w = world();
      const read = await w.reader.pdfCells(
        w.pdf([
          [
            ["Name", "PB", "SB"],
            ["DUPONT", "", "10.72"],
          ],
        ]),
        50,
      );
      if (typeof read === "string") throw new Error(read);
      const [header, line] = read;
      expect(line!.map((cell) => cell.text)).toEqual(["DUPONT", "10.72"]);
      expect(line![1]!.x).toBeCloseTo(header![2]!.x, 0);
      expect(line![1]!.width).toBeGreaterThan(0);
    });

    it("refuses a PDF of too many pages", async () => {
      const w = world();

      expect(await w.reader.pdfLines(w.pdf([[["a"]], [["b"]], [["c"]]]), 2)).toBe("too_long");
    });

    it("refuses a file that is not a PDF", async () => {
      const w = world();

      expect(await w.reader.pdfLines(new TextEncoder().encode("<html></html>"), 50)).toBe(
        "unreadable",
      );
    });
  });
}

/** A real PDF (Helvetica, A4) with each cell at its own place on its line: for the tests only. */
export function minimalPdf(pages: string[][][]): Uint8Array {
  const escape = (text: string) => text.replace(/[\\()]/g, (c) => `\\${c}`);
  const objects: string[] = [];
  const add = (body: string) => objects.push(body) - 1 + 1;
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("PAGES");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const kids = pages.map((lines) => {
    const content = lines
      .flatMap((cells, row) =>
        cells.map(
          (cell, col) =>
            `BT /F1 10 Tf 1 0 0 1 ${40 + col * 110} ${800 - row * 20} Tm (${escape(cell)}) Tj ET`,
        ),
      )
      .join("\n");
    const stream = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    return add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${stream} 0 R ` +
        `/Resources << /Font << /F1 ${font} 0 R >> >> >>`,
    );
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
