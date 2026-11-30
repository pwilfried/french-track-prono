import { eventSlug } from "./competition";
import type { EventGender } from "./event";
import type { Round } from "./rounds";

/** One line of a pasted timetable, read but not yet matched with a known discipline. */
export type TimetableRow = {
  /** Paris time, "YYYY-MM-DDTHH:mm"; null when the line has no valid date and time. */
  localStart: string | null;
  discipline: string;
  gender: EventGender | null;
  round: Round | null;
};

/** One line of the pre-import report. */
export type TimetableLine = {
  row: TimetableRow;
  /** The known discipline matched (accents and case aside); null when unknown. */
  discipline: string | null;
  /** Problems to fix before the line can be kept. */
  problems: ("UNKNOWN_DISCIPLINE" | "INVALID_TIME" | "UNKNOWN_GENDER" | "DUPLICATE")[];
};

export type TimetableParse = { rows: TimetableRow[] } | { error: "TIMETABLE_EMPTY" };

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

const GENDERS: Record<string, EventGender> = {
  f: "F",
  w: "F",
  femme: "F",
  femmes: "F",
  women: "F",
  dames: "F",
  m: "M",
  h: "M",
  homme: "M",
  hommes: "M",
  men: "M",
  x: "X",
  mixte: "X",
  mixed: "X",
};

const ROUND_WORDS: Record<string, Round> = {
  series: "series",
  serie: "series",
  heats: "series",
  heat: "series",
  round1: "series",
  qualif: "series",
  qualifications: "series",
  quart: "quarter",
  quarts: "quarter",
  "quarts de finale": "quarter",
  quarter: "quarter",
  demi: "semi",
  demies: "semi",
  "demi-finales": "semi",
  "demi-finale": "semi",
  semi: "semi",
  semis: "semi",
  finale: "final",
  final: "final",
};

/** "25/06/2027", "25/06" (the year given) or "2027-06-25" as "YYYY-MM-DD"; null when not a date. */
function parseDate(cell: string, year: string): string | null {
  const iso = cell.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const fr = cell.match(/^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}))?$/);
  const [y, m, d] = iso ? [iso[1]!, iso[2]!, iso[3]!] : fr ? [fr[3] ?? year, fr[2]!, fr[1]!] : [];
  if (!y || !m || !d) return null;
  const date = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const check = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== date ? null : date;
}

/** "20:35", "20h35" or "9h" as "HH:mm"; null when not a valid time. */
function parseTime(cell: string): string | null {
  const m = cell.match(/^(\d{1,2})[:h](\d{2})?$/i);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2] ?? "0");
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * Reads a timetable pasted from a spreadsheet: one line per event, cells separated by tab,
 * semicolon or comma. Each cell is recognised by what it holds, in any order: a date, a time
 * (Paris time; a cell "2027-06-25 20:35" holds both), a gender, a round; the remaining text is
 * the discipline. A line with no round is a final. `year` completes dates written "25/06".
 */
export function parseTimetable(text: string, year: string): TimetableParse {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length === 0) return { error: "TIMETABLE_EMPTY" };
  const first = lines[0]!;
  const separator = first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  const rows = lines.map((line): TimetableRow => {
    let date: string | null = null;
    let time: string | null = null;
    let gender: EventGender | null = null;
    let round: Round | null = null;
    const rest: string[] = [];
    for (const raw of line.split(separator)) {
      for (const cell of raw.trim().split(/\s+(?=\d{1,2}[:h]\d{0,2}$)/i)) {
        const key = plain(cell);
        if (!key) continue;
        if (!date && parseDate(key, year)) date = parseDate(key, year);
        else if (!time && parseTime(key)) time = parseTime(key);
        else if (!gender && key in GENDERS) gender = GENDERS[key]!;
        else if (!round && key in ROUND_WORDS) round = ROUND_WORDS[key]!;
        else rest.push(cell.trim());
      }
    }
    return {
      localStart: date && time ? `${date}T${time}` : null,
      discipline: rest.join(" "),
      gender,
      round: round ?? "final",
    };
  });
  return { rows };
}

/**
 * Checks each line: the discipline against the known ones, the time and gender, and the events
 * already in the competition or earlier in the paste (same address).
 */
export function timetableReport(
  rows: TimetableRow[],
  disciplines: string[],
  competition: string,
  existingSlugs: string[],
): TimetableLine[] {
  const known = new Map(disciplines.map((d) => [plain(d), d]));
  const taken = new Set(existingSlugs);
  return rows.map((row) => {
    const discipline = known.get(plain(row.discipline)) ?? null;
    const problems: TimetableLine["problems"] = [];
    if (!discipline) problems.push("UNKNOWN_DISCIPLINE");
    if (!row.localStart) problems.push("INVALID_TIME");
    if (!row.gender) problems.push("UNKNOWN_GENDER");
    if (discipline && row.gender && row.round) {
      const slug = eventSlug(competition, row.gender, discipline, row.round);
      if (taken.has(slug)) problems.push("DUPLICATE");
      else taken.add(slug);
    }
    return { row, discipline, problems };
  });
}
