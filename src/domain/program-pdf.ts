import type { EventGender } from "./event";
import { isNationCode } from "./nation";
import { withoutPara } from "./para-event";
import { printedCity, printedDays, type PrintedHeading } from "./program-heading";
import { isEventTitle } from "./race-history";
import { marksInColumns, marksInOrder, type PdfCell, type PdfMarks } from "./start-list-marks";
import { withoutMasters, withoutYouth } from "./youth-event";

/** One athlete line of a start list read from a PDF, with the PB and SB as written. */
export type PdfAthlete = { name: string; countryCode: string } & PdfMarks;

/** One final read from the PDF, in the order it appears. */
export type PdfFinal = {
  /** The discipline as written, weights removed ("Javelin Throw 600g" becomes "Javelin Throw"). */
  discipline: string;
  gender: EventGender;
  /** "HH:mm", the stadium's local time; null when the PDF gives none. */
  time: string | null;
  /** The day printed above it, "YYYY-MM-DD"; absent when the PDF prints none. */
  day?: string;
  athletes: PdfAthlete[];
  /** Pace makers (PM, PACE): never entered, listed so the admin can check. */
  pacers: PdfAthlete[];
  /** A relay: one line per team (the nation as written is the name), relayers never read. */
  relay: boolean;
  /** Country codes with two teams in a relay ("France", "France U23"): flagged, never merged. */
  sameCountryTeams: string[];
};

/** A block left out of the program. */
export type PdfSkipped = {
  discipline: string;
  gender: EventGender;
  /** UNKNOWN_TITLE: words the app does not know follow the sex ("4x100m Relay Mixed Club Connect"). */
  reason: "NOT_A_FINAL" | "UNREADABLE_ROUND" | "UNKNOWN_TITLE";
  /** The round as written (or the unknown words), to show in the list. */
  round: string;
};

export type ProgramPdfParse =
  | { finals: PdfFinal[]; skipped: PdfSkipped[]; heading: PrintedHeading }
  | { error: "PDF_NO_TEXT" | "PDF_NO_EVENT" };

/** The text of a PDF holds almost nothing: a scan, never guessed at. */
const MIN_TEXT_LENGTH = 20;

const GENDER_WORDS: Record<string, EventGender> = {
  men: "M",
  man: "M",
  women: "F",
  woman: "F",
  mixed: "X",
  boys: "M",
  girls: "F",
};
/** The words that tell an age category with the sex: kept in the discipline (#3341). */
const YOUTH_SEX = /^(?:boys|girls)$/i;

// "100m Men", "4x100m Relay Mixed", "400m Men Para": the sex comes after the discipline.
const TITLE = /^(.+?)\s+(men|women|mixed|boys|girls)(?:\s+(.+))?$/i;
// The round sits left of "Start Time:" on the line after the title ("Heat 1 Start Time: 16:55").
const START_LINE = /^(?:(.*?)\s+)?start\s*time:?\s*(\d{1,2})[:h](\d{2})$/i;
const RELAY = /relay|relais|\b4 ?x ?\d/i;
// "Men's 800m Final", "Boys' 1500m", "U18 Girls 1500m": the sex comes before the discipline.
const HEADER = /^(?:(.+?)\s+)??(men|man|women|woman|mixed|boys|girls)(?:['’]s?)?\s+(.+)$/i;
/** A line about one sex never gives the day of the program, even when it is no title. */
const SEX_FIRST = /^(?:men|man|women|woman|mixed)(?:['’]s)?\s/i;
const NOT_FINAL = /\b(heats?|semi-?finals?|semis?|quarter-?finals?|qualifications?|qualifying)\b/i;
const ROUND_WORD = /\b(?:round|rd)\b/i;
const FINAL = /\bfinals?\b/i;
const TIME = /^(?:start\s*time:?\s*)?(\d{1,2})[:h](\d{2})$/i;
const PACER = /\((?:PM|PACE|PACER|PACEMAKER)\)/i;
// A lane or order number ("4", "8-1"), then a name, a three-letter country code and whatever
// follows (birth date, marks). The number keeps "printed at SAT 27 JUN" out.
const ATHLETE = /^\d+(?:-\d+)?\s+(?:\d+-\d+\s+)?(.+)$/;
// A relay team: lane, country code, nation as written.
const TEAM = /^\d+\s+([A-Z]{3})\s+(.+)$/;
// The header of a table of athletes, and the name of its last column, cut over the lines around it.
const MARK_COLUMNS = /\b(?:PB|SB)\b/;
const RANK_COLUMN = /^(?:world|ranking|world ranking)$/i;
// A relayer of a team: "1 - DUPONT V (2004) 2 - EXEMPLE L".
const RELAYER = /^\d+\s+-\s/;

/** A date older than the last one printed by more than this is a birth date cut from its line. */
const BIRTH_YEARS = 5;

/**
 * The name and the country of an athlete line, and the rest of it (birth date, marks). A surname may hold three capitals (« VAN DER WEKEN
 * Patrizia LUX », « Ali BEN AHMED TUN »): the country is the first code of a nation that no other
 * word of a name follows, else the first code of a nation. With none, the three capitals that end
 * the name are kept as written: the admin settles them. The month of a birth date never counts.
 */
function readAthlete(line: string): { athlete: PdfAthlete; rest: string } | null {
  const words = line.match(ATHLETE)?.[1]!.split(/\s+/) ?? [];
  const places = words.flatMap((word, i) =>
    i > 0 && /^[A-Z]{3}$/.test(word) && !/^\d{1,2}$/.test(words[i - 1]!) ? [i] : [],
  );
  const known = places.filter((i) => isNationCode(words[i]!));
  const endsName = (i: number) => !/^\p{L}/u.test(words[i + 1] ?? "") || known.includes(i + 1);
  const place = known.find(endsName) ?? known[0] ?? places.find(endsName) ?? places[0];
  if (place === undefined) return null;
  const name = words.slice(0, place).join(" ").replace(PACER, "").replace(/\s+/g, " ").trim();
  if (!name) return null;
  return {
    athlete: { name, countryCode: words[place]! },
    rest: words.slice(place + 1).join(" "),
  };
}

/** A title written twice on one line ("800m Men 800m Men") is read once. */
function readOnce(line: string): string {
  const words = line.split(/\s+/);
  const half = words.length / 2;
  if (words.length < 4 || !Number.isInteger(half)) return line;
  const first = words.slice(0, half).join(" ");
  return first === words.slice(half).join(" ") ? first : line;
}

const ROUND_WORDS =
  /\b(?:heats?|semi-?finals?|semis?|quarter-?finals?|qualifications?|qualifying|finals?|round|rd)(?: (?:\d+|[a-z]))?\b/g;

/** Whether these words say nothing but a category (para, age) or a round (« Wheelchair Final »). */
const isCategoryOrRound = (words: string): boolean =>
  !/[\p{L}\d]/u.test(withoutYouth(withoutPara(words)).replace(ROUND_WORDS, " "));

/** Whether these words say nothing but a category (« U18 », « Masters »). */
const isCategory = (words: string): boolean =>
  !/[\p{L}\d]/u.test(withoutMasters(withoutYouth(withoutPara(words))));

type Title = { discipline: string; gender: EventGender; round: string | null };

const joinWords = (...words: (string | undefined)[]) => words.filter(Boolean).join(" ");

/** The sex word of a title when it tells an age too (« Boys »). */
const youthWord = (sex: string) => (YOUTH_SEX.test(sex) ? sex : undefined);

/**
 * A title whose sex comes before the discipline. Only a category may come before the sex, and then,
 * as after « Boys », a known kind of event must follow: « Girls are welcome » is a sentence.
 */
function readHeader(line: string): Title | null {
  const header = line.match(HEADER);
  if (!header) return null;
  const [, category, sex, rest] = header as [string, string | undefined, string, string];
  // A title has no country code; an athlete line starts with a number, never with "Men".
  if (/\s[A-Z]{3}(?:\s|$)/.test(rest)) return null;
  const youth = youthWord(sex);
  if ((category || youth) && !(isCategory(category ?? "") && isEventTitle(rest))) return null;
  const { discipline, round } = splitTitle(rest.trim());
  return {
    discipline: joinWords(discipline, category, youth),
    gender: GENDER_WORDS[sex.toLowerCase()]!,
    round,
  };
}

/** A title whose sex comes after the discipline; only a category and a round may follow the sex. */
function readTitle(line: string): Title | null {
  const title = line.match(TITLE);
  if (!title || (title[3] && !isCategoryOrRound(title[3]))) return null;
  const youth = youthWord(title[2]!);
  if (youth && !isEventTitle(title[1]!)) return null;
  // The space before lets a round that stands alone (« 800m Men Final ») be cut too.
  const after = splitTitle(` ${title[3] ?? ""}`);
  return {
    discipline: joinWords(stripWeight(title[1]!), youth, after.discipline),
    gender: GENDER_WORDS[title[2]!.toLowerCase()]!,
    round: after.round,
  };
}

const MAX_UNKNOWN_WORDS = 3;
/** « Heptathlon Men - 60m Hurdles Heat 1 »: the event and its round follow the sex. */
const COMBINED_TITLE = /^\p{L}+athlon$/iu;

/** A title of a known event followed by words that are neither a category nor a round. */
function readUnknownTitle(line: string): Omit<PdfSkipped, "reason"> | null {
  const title = line.match(TITLE);
  // More words are a sentence: it must not cut the event being read.
  if (!title?.[3] || !isEventTitle(title[1]!)) return null;
  const isStep = COMBINED_TITLE.test(title[1]!) && isEventTitle(title[3]);
  if (!isStep && title[3].split(/\s+/).length > MAX_UNKNOWN_WORDS) return null;
  const discipline = joinWords(stripWeight(title[1]!), youthWord(title[2]!));
  return { discipline, gender: GENDER_WORDS[title[2]!.toLowerCase()]!, round: title[3] };
}

function readTime(line: string): string | null {
  const m = line.trim().match(TIME);
  return m ? formatTime(m[1]!, m[2]!) : null;
}

function formatTime(h: string, min: string): string | null {
  const hour = Number(h);
  const minute = Number(min);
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
  return { discipline: stripWeight(bare), round };
}

/** Weights tell the implement, not the discipline. */
function stripWeight(name: string): string {
  return name.replace(/\s+\d+(?:[.,]\d+)?\s?(?:g|kg)$/i, "").trim();
}

/** The round written left of "Start Time:" (new layout): a lone letter is a side race. */
function classifyPrefix(round: string): "final" | "other" | "unreadable" {
  if (round === "") return "final";
  if (/^[A-Z]$/.test(round)) return round === "A" ? "final" : "other";
  return classifyRound(round);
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
 * and a round that cannot be read is flagged, never guessed. Pace makers are kept apart. The PB and
 * SB are read under their column when the cells of the PDF are given, in the order of the header in a
 * plain text.
 */
export function parseProgramPdf(source: string | PdfCell[][]): ProgramPdfParse {
  const rows = (
    typeof source === "string"
      ? source.split(/\r?\n/).map((text) => ({ text, cells: null }))
      : source.map((cells) => ({ text: cells.map((c) => c.text).join(" "), cells }))
  )
    .map(({ text, cells }) => ({ line: readOnce(text.trim()), cells }))
    .filter(({ line }) => line !== "");
  if (rows.map(({ line }) => line).join("").length < MIN_TEXT_LENGTH) {
    return { error: "PDF_NO_TEXT" };
  }

  const yearOf = (line: string) => Number(printedDays(line)?.to.slice(0, 4) ?? 0);
  const oldest = Math.max(...rows.map(({ line }) => yearOf(line))) - BIRTH_YEARS;
  const heading: PrintedHeading = { days: [], city: null };
  let day: string | undefined; // the last single day printed
  const finals: PdfFinal[] = [];
  const skipped: PdfSkipped[] = [];
  let current: PdfFinal | null = null; // the block being read, when it is kept
  // A title of the new layout waits for the line after it, which carries the round.
  let pending: { discipline: string; gender: EventGender } | null = null;
  // The lines naming the columns of the block being read.
  let header: { line: string; cells: PdfCell[] | null }[] = [];

  const open = (
    discipline: string,
    gender: EventGender,
    round: string | null,
    time: string | null,
  ) => {
    const kind = round === null ? "final" : classifyRound(round);
    openBlock(discipline, gender, kind, round ?? "", time);
  };
  const openBlock = (
    discipline: string,
    gender: EventGender,
    kind: "final" | "other" | "unreadable",
    round: string,
    time: string | null,
  ) => {
    header = [];
    if (kind === "final") {
      current = {
        discipline,
        gender,
        time,
        ...(day ? { day } : {}),
        athletes: [],
        pacers: [],
        relay: RELAY.test(discipline),
        sameCountryTeams: [],
      };
      finals.push(current);
    } else {
      current = null;
      skipped.push({
        discipline,
        gender,
        reason: kind === "other" ? "NOT_A_FINAL" : "UNREADABLE_ROUND",
        round,
      });
    }
  };

  for (const { line, cells } of rows) {
    if (!pending && finals.length === 0 && skipped.length === 0) heading.city ??= printedCity(line);
    const named = readHeader(line);
    const printed = named || SEX_FIRST.test(line) ? null : printedDays(line);
    if (printed && yearOf(line) >= oldest) {
      // A page heading, repeated on every page: kept once.
      if (!heading.days.some((d) => d.from === printed.from && d.to === printed.to)) {
        heading.days.push(printed);
      }
      if (printed.from === printed.to) day = printed.from;
      continue;
    }
    const start = line.match(START_LINE);
    if (start && pending) {
      const { discipline, gender } = pending;
      pending = null;
      openBlock(
        discipline,
        gender,
        classifyPrefix((start[1] ?? "").trim()),
        (start[1] ?? "").trim(),
        formatTime(start[2]!, start[3]!),
      );
      continue;
    }
    if (pending) {
      // No "Start Time:" after the title: no round written, a final.
      open(pending.discipline, pending.gender, null, null);
      pending = null;
    }
    if (start) {
      const open = current as PdfFinal | null;
      if (open) open.time ??= formatTime(start[2]!, start[3]!);
      continue;
    }
    if (named) {
      open(named.discipline, named.gender, named.round, null);
      continue;
    }
    const title = readTitle(line);
    if (title) {
      if (title.round) open(title.discipline, title.gender, title.round, null);
      else pending = title;
      continue;
    }
    const unknown = readUnknownTitle(line);
    if (unknown) {
      current = null;
      skipped.push({ ...unknown, reason: "UNKNOWN_TITLE" });
      continue;
    }
    const block = current as PdfFinal | null;
    if (!block) continue; // lines of a block left out, or before any title
    const time = readTime(line);
    if (time) {
      block.time ??= time;
      continue;
    }
    if (RELAYER.test(line)) continue;
    if (block.relay) {
      const team = line.match(TEAM);
      if (!team) continue;
      if (block.athletes.some((a) => a.countryCode === team[1])) {
        if (!block.sameCountryTeams.includes(team[1]!)) block.sameCountryTeams.push(team[1]!);
      }
      block.athletes.push({ name: team[2]!.trim(), countryCode: team[1]! });
      continue;
    }
    const read = readAthlete(line);
    if (!read) {
      if (MARK_COLUMNS.test(line)) {
        // Printed again on the next page: the last one counts.
        header = [...header.filter((h) => !MARK_COLUMNS.test(h.line)), { line, cells }];
      } else if (RANK_COLUMN.test(line)) header.push({ line, cells });
      continue;
    }
    const { athlete, rest } = read;
    if (PACER.test(line)) {
      block.pacers.push(athlete);
      continue;
    }
    const marks = cells
      ? marksInColumns(
          header.flatMap((h) => h.cells ?? []),
          cells,
          rest,
        )
      : marksInOrder(header.map((h) => h.line).join(" "), rest);
    block.athletes.push({ ...athlete, ...marks });
  }
  if (pending) open(pending.discipline, pending.gender, null, null);

  if (finals.length === 0 && skipped.length === 0) return { error: "PDF_NO_EVENT" };
  return { finals, skipped, heading };
}

/** A title line of a document ("Men's 800m Final", "800m Men"), read once. */
export type EventTitle = {
  discipline: string;
  gender: EventGender;
  /** The round as written on the title line; null when it comes on the next line or is absent. */
  round: string | null;
  /** The title has no round yet: the line after it may carry one ("Heat 1", "Final A"). */
  roundPending: boolean;
};

/** The title a line holds, or null for an athlete line, a header or anything else. */
export function readEventTitle(raw: string): EventTitle | null {
  const line = readOnce(raw.trim());
  const header = readHeader(line);
  if (header) return { ...header, roundPending: false };
  const title = readTitle(line);
  return title && { ...title, roundPending: title.round === null };
}

/** What a round written for a block means: only finals are played; a block without one is a final. */
export function roundKind(round: string | null): "final" | "other" | "unreadable" {
  return classifyRound(round);
}

/** A line that only gives the round of the title above it ("Heat 1", "Final A", "Final"). */
export function readRoundLine(raw: string): string | null {
  const line = raw.trim();
  if (
    !/^(?:(?:heats?|semi-?finals?|semis?|quarter-?finals?|qualifications?|qualifying|finals?|round|rd)(?:\s+\S+)?)$/i.test(
      line,
    )
  ) {
    return null;
  }
  return line;
}
