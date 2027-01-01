import { extractTextItems, getDocumentProxy } from "unpdf";

import type { DocumentReader } from "@/application/race-history";
import type { PdfCell } from "@/domain/start-list-marks";

/** Two text items whose baselines are this close (in PDF points) sit on the same line. */
const SAME_LINE = 2;

/**
 * Reads the text of a PDF with unpdf (PDF.js built for servers): no script of the file runs, no
 * font is loaded, nothing is written. Each line is the text items of one baseline, left to right;
 * the pages follow one another. Too many pages: "too_long" before any page is read.
 */
export function createPdfDocumentReader(): DocumentReader {
  const reader: DocumentReader = {
    async pdfLines(bytes, maxPages) {
      const lines = await reader.pdfCells(bytes, maxPages);
      return typeof lines === "string"
        ? lines
        : lines.map((cells) => cells.map((cell) => cell.text));
    },
    async pdfCells(bytes, maxPages) {
      let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
      try {
        pdf = await getDocumentProxy(new Uint8Array(bytes), {
          disableFontFace: true,
          stopAtErrors: true,
        });
      } catch {
        return "unreadable";
      }
      try {
        if (pdf.numPages > maxPages) return "too_long";
        const { items } = await extractTextItems(pdf);
        return items.flatMap((page) => {
          const lines: { y: number; cells: PdfCell[] }[] = [];
          for (const item of page) {
            const text = item.str.trim();
            if (!text) continue;
            let line = lines.find((l) => Math.abs(l.y - item.y) <= SAME_LINE);
            if (!line) lines.push((line = { y: item.y, cells: [] }));
            line.cells.push({ text, x: item.x, width: item.width });
          }
          return lines
            .sort((a, b) => b.y - a.y)
            .map((line) => line.cells.sort((a, b) => a.x - b.x));
        });
      } catch {
        return "unreadable";
      } finally {
        await pdf.loadingTask.destroy();
      }
    },
  };
  return reader;
}
