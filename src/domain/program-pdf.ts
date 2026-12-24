import type { EventGender } from "./event";

/** One athlete line of a start list read from a PDF. */
export type PdfAthlete = { name: string; countryCode: string };

/** One final read from the PDF, in the order it appears. */
export type PdfFinal = {
  /** The discipline as written, weights removed ("Javelin Throw 600g" becomes "Javelin Throw"). */
  discipline: string;
  gender: EventGender;
  /** "HH:mm", the stadium's local time; null when the PDF gives none. */
  time: string | null;
  athletes: PdfAthlete[];
  /** Pace makers (PM, PACE): never entered, listed so the admin can check. */
  pacers: PdfAthlete[];
};

/** A block left out of the program. */
export type PdfSkipped = {
  discipline: string;
  gender: EventGender;
  reason: "NOT_A_FINAL" | "UNREADABLE_ROUND";
  /** The round as written, to show in the list. */
  round: string;
};

export type ProgramPdfParse =
  { finals: PdfFinal[]; skipped: PdfSkipped[] } | { error: "PDF_NO_TEXT" | "PDF_NO_EVENT" };

/** The text of a PDF holds almost nothing: a scan, never guessed at. */
const MIN_TEXT_LENGTH = 20;

const GENDER_WORDS: Record<string, EventGender> = {
  men: "M",
  man: "M",
  women: "F",
  woman: "F",
  mixed: "X",
};

const HEADER = /^(men|man|women|woman|mixed)(?:['’]s)?\s+(.+)$/i;
const NOT_FINAL = /\b(heats?|semi-?finals?|semis?|quarter-?finals?|qualifications?|qualifying)\b/i;
const ROUND_WORD = /\b(?:round|rd)\b/i;
const FINAL = /\bfinals?\b/i;
const TIME = /^(?:start\s*time:?\s*)?(\d{1,2})[:h](\d{2})$/i;
const PACER = /\((?:PM|PACE|PACER|PACEMAKER)\)/i;
// A name, then a three-letter country code, then whatever follows (birth date, marks).
const ATHLETE = /^(?:\d+\s+)?(?:\d+-\d+\s+)?(.+?)\s+([A-Z]{3})(?:\s|$)/;

function readTime(line: string): string | null {
  const m = line.trim().match(TIME);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** Splits "800m Final" into the discipline and the round words written after it. */
function splitTitle(title: string): { discipline: string; round: string | null } {
  const found = title.match(
    /\s+(?:(?:heats?|semi-?finals?|semis?|quarter-?finals?|qualifications?|qualifying|finals?)(?:\s+\d+)?|(?:round|rd)(?:\s+\S+)?)$/i,
  );
  const round = found ? found[0].trim() : null;
  const bare = found ? title.slice(0, found.index) : title;
  // Weights tell the implement, not the discipline.
  const discipline = bare.replace(/\s+\d+(?:[.,]\d+)?\s?(?:g|kg)$/i, "").trim();
  return { discipline, round };
}

/** What a round written after the discipline means for the game: only finals are played. */
function classifyRound(round: string | null): "final" | "other" | "unreadable" {
  if (round === null) return "final"; // no round written (a meeting): a final
  if (FINAL.test(round) && !NOT_FINAL.test(round)) return "final";
  if (NOT_FINAL.test(round)) return "other";
  if (ROUND_WORD.test(round)) return /\d/.test(round) ? "other" : "unreadable";
  return "unreadable";
}

/**
 * Reads the text of a start list PDF: one block per event, a title line ("Men's 800m Final"),
 * the start time, then one line per athlete. Only finals are kept (a block with no round written
 * is a final); heats, semi-finals and qualifications are listed as left out with their athletes,
 * and a round that cannot be read is flagged, never guessed. Pace makers are kept apart.
 */
export function parseProgramPdf(text: string): ProgramPdfParse {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.join("").length < MIN_TEXT_LENGTH) return { error: "PDF_NO_TEXT" };

  const finals: PdfFinal[] = [];
  const skipped: PdfSkipped[] = [];
  let current: PdfFinal | null = null; // the block being read, when it is kept

  for (const line of lines) {
    const header = line.match(HEADER);
    // A title has no country code; an athlete line starts with a number, never with "Men".
    if (header && !/\s[A-Z]{3}(?:\s|$)/.test(header[2]!)) {
      const gender = GENDER_WORDS[header[1]!.toLowerCase()]!;
      const { discipline, round } = splitTitle(header[2]!.trim());
      const kind = classifyRound(round);
      if (kind === "final") {
        current = { discipline, gender, time: null, athletes: [], pacers: [] };
        finals.push(current);
      } else {
        current = null;
        skipped.push({
          discipline,
          gender,
          reason: kind === "other" ? "NOT_A_FINAL" : "UNREADABLE_ROUND",
          round: round ?? "",
        });
      }
      continue;
    }
    if (!current) continue; // lines of a block left out, or before any title
    const time = readTime(line);
    if (time) {
      current.time ??= time;
      continue;
    }
    const athlete = line.match(ATHLETE);
    if (!athlete) continue;
    const entry = {
      name: athlete[1]!.replace(PACER, "").replace(/\s+/g, " ").trim(),
      countryCode: athlete[2]!,
    };
    if (!entry.name) continue;
    (PACER.test(line) ? current.pacers : current.athletes).push(entry);
  }

  if (finals.length === 0 && skipped.length === 0) return { error: "PDF_NO_EVENT" };
  return { finals, skipped };
}
