import type { DocumentReader } from "@/application/race-history";

/** The width of a column of the fake. */
const COLUMN = 110;

/**
 * Test double of the DocumentReader port: a "PDF" is the text of its bytes, pages separated by a
 * form feed, cells by a tab. A file that does not start with « %PDF » is unreadable, as for the
 * real reader. Each tab is a column, COLUMN wide: an empty cell keeps its place.
 */
export function createInMemoryDocumentReader(): DocumentReader {
  const reader: DocumentReader = {
    async pdfLines(bytes, maxPages) {
      const lines = await reader.pdfCells(bytes, maxPages);
      return typeof lines === "string"
        ? lines
        : lines.map((cells) => cells.map((cell) => cell.text));
    },
    async pdfCells(bytes, maxPages) {
      const text = new TextDecoder().decode(bytes);
      if (!text.startsWith("%PDF")) return "unreadable";
      const pages = text.slice(4).split("\f");
      if (pages.length > maxPages) return "too_long";
      return pages.flatMap((page) =>
        page
          .split("\n")
          .map((line) =>
            line
              .split("\t")
              .map((cell, i) => ({
                text: cell.trim(),
                x: i * COLUMN,
                width: cell.trim().length * 5,
              }))
              .filter((cell) => cell.text !== ""),
          )
          .filter((cells) => cells.length > 0),
      );
    },
  };
  return reader;
}

/** The bytes the fake reads as a PDF of these pages (lines of tab-separated cells). */
export function fakePdf(pages: string[][][]): Uint8Array {
  return new TextEncoder().encode(
    `%PDF${pages.map((lines) => lines.map((cells) => cells.join("\t")).join("\n")).join("\f")}`,
  );
}
