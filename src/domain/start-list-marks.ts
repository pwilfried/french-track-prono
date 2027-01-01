/** One piece of text of a PDF line, where it starts and how wide it is (in PDF points). */
export type PdfCell = { text: string; x: number; width: number };

/** The PB and SB of an athlete as a start list writes them; absent when not read for sure. */
export type PdfMarks = { personalBest?: string; seasonBest?: string };

type Column = "PB" | "SB" | "other";

/** "10.47", "1:42.43", "10,47", with what may follow ("10.72w", refused later). */
const MARK = /^\d+(?:[.:,]\d+)+\S*$/;
const WHOLE = /^\d+$/;
const BLANK = /^[-–—]$/;
/** Other columns of marks a header may hold. */
const MARK_COLUMN = /^(?:PB|SB|NR|WR|WL|AR|CR|MR)$/;

const columnOf = (word: string): Column => (word === "PB" || word === "SB" ? word : "other");

/** What follows the country code without the date of birth and the sport classes: marks and rank. */
const numbers = (rest: string) =>
  rest
    .trim()
    .replace(/^(?:\d{1,2}\s+[A-Za-z]{3,}\.?\s+)?(?:19|20)\d{2}(?=\s|$)/, "")
    .split(/\s+/)
    .filter((word) => word !== "" && !/^[TF]\d{2}$/.test(word));

function marksOf(read: { column: Column; text: string }[]): PdfMarks {
  const under = (column: Column) => read.filter((r) => r.column === column);
  const [pb, sb] = [under("PB"), under("SB")];
  // Two marks under one column: the line is not laid out like its header.
  if (pb.length > 1 || sb.length > 1) return {};
  return {
    ...(pb[0] && !BLANK.test(pb[0].text) && { personalBest: pb[0].text }),
    ...(sb[0] && !BLANK.test(sb[0].text) && { seasonBest: sb[0].text }),
  };
}

/**
 * The marks of a plain text line, in the order of its header. Every column of marks must be filled
 * (a dash counts), with a rank at most after them: an empty one cannot be told, so nothing is read.
 */
export function marksInOrder(header: string, rest: string): PdfMarks {
  const columns = header.split(/\s+/).filter((word) => MARK_COLUMN.test(word));
  const words = numbers(rest);
  const marks = words.slice(0, columns.length);
  const after = words.slice(columns.length);
  const all = (...kinds: RegExp[]) => marks.every((word) => kinds.some((kind) => kind.test(word)));
  const ranked = after.length === 1 && (WHOLE.test(after[0]!) || BLANK.test(after[0]!));
  // Points are whole numbers like the rank: read only when the rank is there too.
  const sure =
    (after.length === 0 && all(MARK, BLANK)) || (ranked && (all(MARK, BLANK) || all(WHOLE, BLANK)));
  if (marks.length < columns.length || !sure) return {};
  return marksOf(marks.map((text, i) => ({ column: columnOf(columns[i]!), text })));
}

/** The words of a line of cells, each with the place of its middle. */
function placedWords(cells: PdfCell[]): { text: string; middle: number }[] {
  return cells.flatMap(({ text, x, width }) =>
    [...text.matchAll(/\S+/g)].map((word) => ({
      text: word[0],
      middle: x + (width * (word.index + word[0].length / 2)) / text.length,
    })),
  );
}

/** The marks of a PDF line, each read under the nearest column: an empty cell shifts nothing. */
export function marksInColumns(header: PdfCell[], line: PdfCell[], rest: string): PdfMarks {
  const columns = placedWords(header);
  if (!columns.some((c) => columnOf(c.text) !== "other")) return {};
  const after = placedWords(line).slice(-rest.trim().split(/\s+/).length);
  const kept = numbers(rest);
  return marksOf(
    after
      // The date of birth comes first: only the last words are marks and a rank.
      .slice(after.length - kept.length)
      .filter((word) => MARK.test(word.text) || WHOLE.test(word.text))
      .map((word) => {
        const nearest = columns.reduce((best, c) =>
          Math.abs(c.middle - word.middle) < Math.abs(best.middle - word.middle) ? c : best,
        );
        return { column: columnOf(nearest.text), text: word.text };
      }),
  );
}
