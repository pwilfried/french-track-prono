import type { DocumentReader } from "@/application/race-history";

/** A DocumentReader from the reading of its cells: a line of text is its cells without places. */
export function readerOfCells(pdfCells: DocumentReader["pdfCells"]): DocumentReader {
  return {
    pdfCells,
    async pdfLines(bytes, maxPages) {
      const lines = await pdfCells(bytes, maxPages);
      return typeof lines === "string"
        ? lines
        : lines.map((cells) => cells.map((cell) => cell.text));
    },
  };
}
