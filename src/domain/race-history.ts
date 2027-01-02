// The races of an athlete (#1264): in the Manager, an athlete earns at every competition they run,
// so the price reads how often they run, by season of the game and by level. The admin imports the
// meetings of the past one by one (the timing PDF, the World Athletics page saved as .html, or a
// pasted text); the competitions of the game count for the current season. Pure rules: reading the
// lines of a file, linking the names to the catalogue, adding up the counts.

import type { EventGender } from "./event";
import { isParaEvent, isParaHeading, titleKey } from "./para-event";
import { oppositeSex } from "./same-athlete";
import { levenshtein, MAX_DISTANCE, NAME_HEADERS, plain, sameSurname } from "./start-list-import";
import { nameKey } from "./wikidata-match";
import { isMastersEvent } from "./youth-event";

/** The race level of a competition or a meeting; « other » does not count. */
export const RACE_LEVELS = [
  "diamond_league",
  "championship",
  "france_elite",
  "tour_gold",
  "other",
] as const;
export type RaceLevel = (typeof RACE_LEVELS)[number];
/** The levels that count, in the order the pages show them. */
export const COUNTED_LEVELS = RACE_LEVELS.filter((l) => l !== "other") as Exclude<
  RaceLevel,
  "other"
>[];
export type CountedLevel = (typeof COUNTED_LEVELS)[number];

export const isRaceLevel = (value: string): value is RaceLevel =>
  (RACE_LEVELS as readonly string[]).includes(value);
export const isCountedLevel = (value: string): value is CountedLevel =>
  (COUNTED_LEVELS as readonly string[]).includes(value);

/** What the admin imports: a start list, or results (which replace it, a withdrawal no longer counts). */
export type MeetingKind = "results" | "start_list";
export const MEETING_KINDS: MeetingKind[] = ["results", "start_list"];

/** Largest count of races the admin can set for one season and one level. */
export const MAX_RACES = 30;
/** Largest file read (PDF or HTML), and most pages of a PDF. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_PAGES = 50;
/** Longest paste, and most lines in it. */
export const MAX_PASTE_CHARS = 200_000;
export const MAX_PASTE_LINES = 3_000;
/** Longest meeting name and event title kept. */
export const MAX_MEETING_NAME = 120;
const MAX_EVENT = 80;

/** One athlete read in a file or a paste, in one event. Marks only from a timing PDF. */
export type MeetingRow = {
  name: string;
  event: string;
  /** YYYY-MM-DD, when the file gives it. */
  birthDate: string | null;
  pb: string | null;
  sb: string | null;
  /** Three capitals, when the file gives it (needed to create an unknown athlete, #1914). */
  countryCode?: string | null;
};

export type MeetingReadError = "MEETING_EMPTY" | "MEETING_TOO_LONG";

/**
 * A pasted name, read like a name in a file (#2076): format characters (category Cf, such as
 * U+202E or U+200B) removed, full-width letters folded (NFKC), then only letters and « '’.- ».
 * A word that mixes alphabets (a Cyrillic « е » among Latin letters) is refused: the line is
 * ignored, as it would make a second athlete that looks like the first. Null if not a name.
 */
function pastedName(raw: string): string | null {
  const name = raw
    .replace(/\p{Cf}/gu, "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_MEETING_NAME);
  if (name === "") return null;
  const words = name.split(" ");
  const scripts = ["Latin", "Cyrillic", "Greek", "Han", "Arabic", "Hebrew"].map(
    (s) => new RegExp(`\\p{Script=${s}}`, "u"),
  );
  const ok = words.every(
    (w) => NAME_WORD.test(w) && scripts.filter((re) => re.test(w)).length <= 1,
  );
  return ok ? name : null;
}

/**
 * A pasted text: one line per athlete, the name then the event, separated by a tab, a semicolon
 * or a comma (the event may be left out). A header line (« Nom ») is skipped.
 */
export function readPastedMeeting(
  text: string,
): { rows: MeetingRow[] } | { error: MeetingReadError } {
  if (text.length > MAX_PASTE_CHARS) return { error: "MEETING_TOO_LONG" };
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length > MAX_PASTE_LINES) return { error: "MEETING_TOO_LONG" };
  const rows = lines
    .map((line) => line.split(/\t|;|,/).map((cell) => cell.trim()))
    .filter((cells, i) => !(i === 0 && NAME_HEADERS.includes(plain(cells[0] ?? ""))))
    .map((cells) => [pastedName(cells[0] ?? ""), ...cells.slice(1)] as (string | null)[])
    .filter((cells) => cells[0])
    .map((cells) => ({
      name: cells[0]!,
      event: (cells[1] ?? "").slice(0, MAX_EVENT),
      birthDate: null,
      pb: null,
      sb: null,
      countryCode: /^[A-Z]{3}$/.test(cells[2] ?? "") ? cells[2]! : null,
    }));
  return rows.length === 0 ? { error: "MEETING_EMPTY" } : { rows };
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** The accents of the named entities (« &eacute; » is « é »). */
const ACCENTS: Record<string, string> = {
  acute: "\u0301",
  grave: "\u0300",
  circ: "\u0302",
  uml: "\u0308",
  tilde: "\u0303",
  cedil: "\u0327",
  ring: "\u030a",
  caron: "\u030c",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n =
        code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isInteger(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
    }
    const accented = code.match(/^([a-z])(acute|grave|circ|uml|tilde|cedil|ring|caron)$/i);
    if (accented) return (accented[1]! + ACCENTS[accented[2]!]).normalize("NFC");
    if (code.toLowerCase() === "szlig") return "ß";
    if (code.toLowerCase() === "oslash") return code[0] === "O" ? "Ø" : "ø";
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/**
 * The lines of a saved HTML page, each as its cells: a table row gives one line of cells, a
 * heading or a block one line. Read as text: scripts, styles and comments are dropped, nothing runs.
 */
export function htmlLines(html: string): string[][] {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/(td|th)\s*>/gi, "\u0001")
    .replace(
      /<\/?(tr|table|thead|tbody|h[1-6]|p|div|li|ul|ol|section|header|br|caption)\b[^>]*>/gi,
      "\n",
    )
    .replace(/<[^>]*>/g, " ");
  return decodeEntities(text)
    .split("\n")
    .map((line) =>
      line
        .split("\u0001")
        .map((cell) => cell.replace(/\s+/g, " ").trim())
        .filter(Boolean),
    )
    .filter((cells) => cells.length > 0);
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const FRENCH_MONTHS: Record<string, number> = { fev: 2, avr: 4, mai: 5, juin: 6, juil: 7, aou: 8 };
const DATE_PATTERNS = [
  /\b(\d{4})-(\d{2})-(\d{2})\b/,
  /\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/,
  /\b(\d{1,2})[ -]([A-Za-zéû]{3,4})\.?[ -](\d{4})\b/,
];

const pad = (n: number) => String(n).padStart(2, "0");

/** The date of birth of a line, YYYY-MM-DD, and the line without it. */
function birthDateOf(line: string): { date: string | null; rest: string } {
  for (const [i, pattern] of DATE_PATTERNS.entries()) {
    const found = line.match(pattern);
    if (!found) continue;
    let [year, month, day] = [0, 0, 0];
    if (i === 0) [year, month, day] = [Number(found[1]), Number(found[2]), Number(found[3])];
    else if (i === 1) [day, month, year] = [Number(found[1]), Number(found[2]), Number(found[3])];
    else {
      const word = plain(found[2]!);
      month = MONTHS.indexOf(word.slice(0, 3)) + 1 || FRENCH_MONTHS[word] || 0;
      [day, year] = [Number(found[1]), Number(found[3])];
    }
    if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) continue;
    return { date: `${year}-${pad(month)}-${pad(day)}`, rest: line.replace(found[0], " ") };
  }
  return { date: null, rest: line };
}

const NAME_WORD = /^\p{L}[\p{L}'’.-]*$/u;
const isUpper = (word: string) => /\p{L}{2}/u.test(word) && word === word.toUpperCase();
const isCountry = (word: string) => /^[A-Z]{3}$/.test(word);
/** The words a timing sheet prints next to a mark, never a name. */
const NOT_NAMES = new Set([
  "PB",
  "SB",
  "WL",
  "WR",
  "NR",
  "AR",
  "CR",
  "MR",
  "DLR",
  "DQ",
  "DNF",
  "DNS",
  "NM",
]);

/** The words of a header line (« Rank Bib NAME Country »), never in a name. */
const HEADER_WORDS = new Set(
  "rank place pos lane bib dossard couloir name nom athlete athletes nat country pays born date birth result results mark marque perf points team equipe club".split(
    " ",
  ),
);

/** A name in a list of words: « NOM Prénom » or « Prénom NOM », the country code dropped. */
function nameIn(words: string[]): string | null {
  const kept = words.length >= 3 && isCountry(words.at(-1)!) ? words.slice(0, -1) : words;
  if (
    kept.length < 2 ||
    !kept.every((w) => NAME_WORD.test(w) && !NOT_NAMES.has(w) && !HEADER_WORDS.has(plain(w)))
  ) {
    return null;
  }
  const name = kept.join(" ");
  if (isEventTitle(name)) return null;
  return kept.some(isUpper) && kept.some((w) => !isUpper(w)) ? name : null;
}

/** The longest run of words that reads as a name, in a line whose words are split apart. */
function nameInWords(words: string[]): string | null {
  let best: string | null = null;
  for (let start = 0; start < words.length; start++) {
    for (let end = words.length; end > start + 1; end--) {
      const name = nameIn(words.slice(start, end));
      if (name && name.length > (best?.length ?? 0)) best = name;
      if (name) break;
    }
  }
  return best;
}

const EVENT_WORDS =
  /(\b\d{2,5} ?m\b|\bmet(?:re|er)s?\b|\bmile\b|hurdles|haies|steeple|high jump|pole vault|long jump|triple jump|shot put|discus|hammer|javelin|hauteur|perche|longueur|triple saut|\bpoids\b|disque|marteau|javelot|d[ée]cathlon|heptathlon|pentathlon|relay|relais|\b4 ?x ?\d|wheelchair|fauteuil)/i;
/** An event by its discipline, or a para heading that gives none (« T54 Women », #2927). */
export const isEventTitle = (line: string) => EVENT_WORDS.test(line) || isParaHeading(line);
const RELAY = /relay|relais|\b4 ?x ?\d/i;
const MARK = /^\d{1,2}(?:[:.]\d{2}){1,2}$|^\d{1,2}[.,]\d{1,2}$/;

/** Where the PB and SB columns stand in a header line, in the order they come; null if none. */
function recordColumns(words: string[]): ("pb" | "sb")[] | null {
  const kinds = words.flatMap((w) => {
    const word = w.toUpperCase();
    if (word === "PB" || word === "RP") return ["pb" as const];
    if (word === "SB" || word === "MPS") return ["sb" as const];
    return [];
  });
  return kinds.includes("pb") && kinds.includes("sb") ? kinds : null;
}

/**
 * The athletes of a timing PDF or a saved results page, as lines of cells. A line that names no
 * athlete and reads as an event (« 100m Women », « Long Jump ») starts an event; the relays are
 * skipped (no athlete's name), as a withdrawal (DNS) is. When a header line has PB and SB columns,
 * the last marks of an athlete's line are their PB and SB (a start list); otherwise none.
 */
export function readMeetingLines(lines: string[][]): MeetingRow[] {
  const rows: MeetingRow[] = [];
  let event = "";
  let relay = false;
  let records: ("pb" | "sb")[] | null = null;
  for (const cells of lines) {
    const line = cells.join(" ").replace(/\s+/g, " ").trim();
    const { date, rest } = birthDateOf(line);
    const words = rest.split(" ").filter(Boolean);
    const name =
      cells.map((cell) => nameIn(cell.split(/\s+/).filter(Boolean))).find(Boolean) ??
      nameInWords(words);
    if (!name) {
      if (isEventTitle(line) && line.length <= MAX_EVENT && !MARK.test(words[0] ?? "")) {
        event = line;
        relay = RELAY.test(line);
        records = null;
      } else {
        records = recordColumns(words) ?? records;
      }
      continue;
    }
    if (relay || words.some((w) => w.toUpperCase() === "DNS")) continue;
    const marks = words.filter((w) => MARK.test(w));
    const mark = (kind: "pb" | "sb") => {
      if (!records) return null;
      const fromEnd = records.length - records.indexOf(kind);
      return marks.length >= records.length ? (marks.at(-fromEnd) ?? null) : null;
    };
    const nameWords = name.split(" ");
    const countryCode = words.find((w) => isCountry(w) && !nameWords.includes(w)) ?? null;
    rows.push({ name, event, birthDate: date, pb: mark("pb"), sb: mark("sb"), countryCode });
  }
  return rows;
}

/** An athlete of the catalogue, as the import links names to them. */
export type CatalogueAthlete = {
  athleteId: string;
  slug: string;
  name: string;
  countryCode: string;
  birthDate: string | null;
  gender?: EventGender;
};

/** The words of a name in any order, without accents nor case: « NOM Prénom » = « Prénom NOM ». */
export const matchKey = (name: string) => nameKey(name).split(" ").filter(Boolean).sort().join(" ");

/** One person of the import: the events they ran, linked to the catalogue or not. */
export type MeetingLine = {
  name: string;
  birthDate: string | null;
  events: string[];
  /** How many lines of the file named them (more than one: a duplicate, counted once). */
  lines: number;
  pb: string | null;
  sb: string | null;
  countryCode: string | null;
} & (
  | { status: "linked"; athlete: CatalogueAthlete }
  | { status: "unknown"; suggestions: CatalogueAthlete[] }
);

/**
 * Links the names read to the catalogue (same rule as #1192): the name without accents nor case,
 * in any word order; two athletes of the same name are told apart by the date of birth when both
 * are known. A name left over is unknown, with the close names of the catalogue as suggestions.
 * A person named on several lines (several events) is one line here: one race at the meeting.
 * A man and a woman of the same name are two people, told apart by their events (#3343); an event
 * that gives no sex is the one of the others of that name, when they agree.
 */
export function linkMeetingRows(rows: MeetingRow[], catalogue: CatalogueAthlete[]): MeetingLine[] {
  const byKey = new Map<string, CatalogueAthlete[]>();
  for (const athlete of catalogue) {
    const key = matchKey(athlete.name);
    byKey.set(key, [...(byKey.get(key) ?? []), athlete]);
  }
  const nameOf = (row: MeetingRow) => `${matchKey(row.name)}|${row.birthDate ?? ""}`;
  const sexes = new Map<string, Set<"F" | "M">>();
  for (const row of rows) {
    const sex = eventGender(row.event);
    if (sex) sexes.set(nameOf(row), (sexes.get(nameOf(row)) ?? new Set()).add(sex));
  }
  const people = new Map<string, MeetingLine>();
  for (const row of rows) {
    const key = matchKey(row.name);
    if (!key) continue;
    const named = [...(sexes.get(nameOf(row)) ?? [])];
    const sex = eventGender(row.event) ?? (named.length === 1 ? named[0]! : null);
    const sameName = (byKey.get(key) ?? []).filter((a) => !oppositeSex(a.gender, sex));
    const born = row.birthDate
      ? sameName.filter((a) => !a.birthDate || a.birthDate === row.birthDate)
      : sameName;
    const exact = row.birthDate ? born.filter((a) => a.birthDate === row.birthDate) : [];
    const found = exact.length === 1 ? exact : born;
    const personKey =
      found.length === 1 ? `#${found[0]!.athleteId}` : `${nameOf(row)}|${sex ?? ""}`;
    const known = people.get(personKey);
    if (known) {
      if (row.event && !known.events.includes(row.event)) known.events.push(row.event);
      known.lines += 1;
      known.pb ??= row.pb;
      known.sb ??= row.sb;
      known.countryCode ??= row.countryCode ?? null;
      continue;
    }
    const base = {
      name: row.name,
      birthDate: row.birthDate,
      events: row.event ? [row.event] : [],
      lines: 1,
      pb: row.pb,
      sb: row.sb,
      countryCode: row.countryCode ?? null,
    };
    people.set(
      personKey,
      found.length === 1
        ? { ...base, status: "linked", athlete: found[0]! }
        : {
            ...base,
            status: "unknown",
            suggestions: suggestionsFor(row, sex, sameName, catalogue),
          },
    );
  }
  return [...people.values()];
}

/**
 * The athletes of the same name, or else up to 5: the close names, closest first (the same name of
 * the other sex before all), then the same surname, country and sex under another first name (#2924), unless born another year.
 */
function suggestionsFor(
  row: MeetingRow,
  sex: "F" | "M" | null,
  sameName: CatalogueAthlete[],
  catalogue: CatalogueAthlete[],
): CatalogueAthlete[] {
  if (sameName.length > 0) return sameName;
  const key = matchKey(row.name);
  const close = catalogue
    .map((athlete) => ({ athlete, distance: levenshtein(key, matchKey(athlete.name)) }))
    .filter(({ distance }) => distance <= MAX_DISTANCE)
    .sort((a, b) => a.distance - b.distance || a.athlete.name.localeCompare(b.athlete.name))
    .map(({ athlete }) => athlete);
  const read = { name: row.name, countryCode: row.countryCode ?? null };
  const namesakes = sameSurname(read, sex, catalogue).filter((a) =>
    sameBirthYear(a.birthDate, row.birthDate),
  );
  return [...close, ...namesakes]
    .filter((a, i, all) => all.findIndex((o) => o.athleteId === a.athleteId) === i)
    .slice(0, 5);
}

/** False only when both dates are known and of two years. */
const sameBirthYear = (a: string | null, b: string | null) =>
  !a || !b || a.slice(0, 4) === b.slice(0, 4);

/** A race walk: « 1 Mile Walk » is not the mile, nor « 5000m Walk » the 5000 m (#2944). */
export const isWalk = (title: string): boolean => /\b(?:walk|marche)\b/i.test(title);

const COMBINED =
  /\b(?:(?:pent|hept|dec|oct|tetr)athlons?|combined(?: events?)?|combinee?s?|multi[ -]?events?)\b/g;

/** One event of a combined one (« Pentathlon Shot Put », « Heptathlon 60m »), not the whole (#3341). */
function isCombinedStep(title: string): boolean {
  const rest = title.replace(COMBINED, " ");
  return rest !== title && (EVENT_WORDS.test(rest) || /\d ?m?h\b/.test(rest));
}

/**
 * The thousands of a distance joined (« 10,000m », « 10 000 m »). After a space, only the round
 * ones and 1 500: in « 12 100m », 12 is the number of the event.
 */
const joinThousands = (title: string): string =>
  title
    .replace(/\b(\d{1,2})(?:[,.'’](\d{3})| (000))(?!\d)/g, "$1$2$3")
    .replace(/\b1 500(?!\d)/g, "1500");

const STEEPLE_DISTANCE = /\b(\d{3,5}) ?(?:m(?:et(?:re|er)s?)?\b|steeple)/;

/**
 * The discipline of the app an event title names (« 100m Women » is « 100 m »), to propose a PB
 * or SB; null for a relay, a para or masters event, a walk, one event of a combined one or an event
 * the app does not know. A youth title keeps its discipline here: a program reads `wantedName`.
 */
export function eventDiscipline(title: string): string | null {
  const t = joinThousands(titleKey(title));
  if (RELAY.test(t) || isParaEvent(t) || isMastersEvent(t) || isWalk(t) || isCombinedStep(t)) {
    return null;
  }
  if (/steeple/.test(t)) {
    return Number(t.match(STEEPLE_DISTANCE)?.[1] ?? 3000) === 3000 ? "3000 m steeple" : null;
  }
  const field: [RegExp, string][] = [
    [/high jump|hauteur/, "Saut en hauteur"],
    [/pole vault|perche/, "Saut à la perche"],
    [/triple/, "Triple saut"],
    [/long jump|longueur/, "Saut en longueur"],
    [/shot put|poids/, "Lancer du poids"],
    [/discus|disque/, "Lancer du disque"],
    [/hammer|marteau/, "Lancer du marteau"],
    [/javelin|javelot/, "Javelot"],
    [/heptathlon/, "Heptathlon"],
    [/decathlon/, "Décathlon"],
  ];
  const named = field.find(([pattern]) => pattern.test(t));
  if (named) return named[1];
  const metres = t.match(/\b(\d{2,5}) ?m(?:et(?:re|er)s)?\b/);
  if (!metres) return null;
  const distance = Number(metres[1]);
  const hurdles = /hurdles|haies|\bh\b/.test(t);
  if (hurdles) return [60, 100, 110, 400].includes(distance) ? `${distance} m haies` : null;
  return distance === 10_000 ? "10 000 m" : `${distance} m`;
}

/** What the database counts for an athlete in a season and a level. */
export type RaceCountRow = {
  season: number;
  level: CountedLevel;
  /** Meetings of the past the athlete ran. */
  history: number;
  /** Competitions of the game they are entered in (current season only). */
  game: number;
  /** The admin's correction, kept apart. */
  adjustment: number;
};

/** The races of a season: by level (never below zero), and in all. */
export type SeasonRaces = {
  season: number;
  byLevel: Record<CountedLevel, { counted: number; adjustment: number; total: number }>;
  total: number;
};

/** The counts by season, latest first, each level present even at zero. */
export function racesBySeason(rows: RaceCountRow[]): SeasonRaces[] {
  const seasons = [...new Set(rows.map((r) => r.season))].sort((a, b) => b - a);
  return seasons.map((season) => {
    const byLevel = Object.fromEntries(
      COUNTED_LEVELS.map((level) => {
        const row = rows.find((r) => r.season === season && r.level === level);
        const counted = row ? row.history + row.game : 0;
        const adjustment = row?.adjustment ?? 0;
        return [level, { counted, adjustment, total: Math.max(0, counted + adjustment) }];
      }),
    ) as SeasonRaces["byLevel"];
    return {
      season,
      byLevel,
      total: COUNTED_LEVELS.reduce((sum, level) => sum + byLevel[level].total, 0),
    };
  });
}

/** Most athletes an import may create at once (#1914). */
export const MAX_CREATED_ATHLETES = 100;

/** « 100m Women » is F, « Long Jump Men » is M; null when the event does not say. */
export function eventGender(event: string): "F" | "M" | null {
  if (/\b(women|woman|femmes?|dames?|filles?)\b/i.test(event)) return "F";
  if (/\b(men|man|hommes?|messieurs|gar[cç]ons)\b/i.test(event)) return "M";
  return null;
}

/** The sex of an unknown line, as its events say it; null when none does. */
export const lineGender = (line: MeetingLine): "F" | "M" | null =>
  line.events.map(eventGender).find(Boolean) ?? null;

/** What creating an unknown line takes from the file: null when something is missing. */
export type NewAthlete = {
  name: string;
  countryCode: string;
  gender: "F" | "M";
  birthDate: string | null;
};

/**
 * The athlete an unknown line would create, or why not: « duplicate » when the catalogue already
 * holds the same name (same rule as the link, so a doubt is never made into a second athlete; a man
 * and a woman are two),
 * « incomplete » when the file gives no country or no gender (the events say Women or Men).
 */
export function newAthleteOf(line: MeetingLine): NewAthlete | "duplicate" | "incomplete" {
  if (line.status !== "unknown") return "duplicate";
  const gender = lineGender(line);
  const key = matchKey(line.name);
  if (line.suggestions.some((a) => matchKey(a.name) === key && !oppositeSex(a.gender, gender))) {
    return "duplicate";
  }
  if (!line.countryCode || !gender) return "incomplete";
  return {
    name: line.name,
    countryCode: line.countryCode,
    gender,
    birthDate: line.birthDate,
  };
}

/**
 * The athlete an unknown line looks like (#1914): a close name of the catalogue, or the same surname
 * under another first name (#2924), or the same name on a file of the other sex (maybe a mistake on
 * it, #3343), of the same country and, when both dates of birth are known, the same year. The admin
 * confirms it with a tap; it is never linked without. Null when none fits.
 */
export function nearMatchOf(line: MeetingLine): CatalogueAthlete | null {
  if (line.status !== "unknown" || !line.countryCode) return null;
  const key = matchKey(line.name);
  const gender = lineGender(line);
  return (
    line.suggestions.find(
      (a) =>
        (matchKey(a.name) !== key || oppositeSex(a.gender, gender)) &&
        a.countryCode === line.countryCode &&
        sameBirthYear(a.birthDate, line.birthDate),
    ) ?? null
  );
}
