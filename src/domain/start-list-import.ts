import { firstLast, printedSurname } from "./athlete-name";
import type { EventGender } from "./event";
import { catalogueKey, oppositeSex } from "./same-athlete";

/** One line of a pasted start list. */
export type ImportRow = {
  name: string;
  countryCode: string | null;
  seasonBest: string | null;
  /** Read and shown to the admin only: the import never writes it. */
  personalBest: string | null;
};

export type ImportParse = { rows: ImportRow[] } | { error: "CSV_EMPTY" | "CSV_NO_NAME" };

/** An athlete of the catalogue, as the imports compare names with them. */
type KnownName = {
  name: string;
  /** The other spellings an admin linked to them: as good as the name. */
  variants?: string[];
  countryCode: string;
  gender?: EventGender;
  /** A relay team: no first name, no surname. */
  team?: boolean;
};
type Candidate = KnownName & { athleteId: string };

/** One line of the pre-import report. */
export type ImportLine =
  | { row: ImportRow; status: "matched"; athlete: Candidate }
  | { row: ImportRow; status: "ambiguous"; choices: Candidate[] }
  | { row: ImportRow; status: "new" };

/** Largest number of edits for two names to be "the same athlete, misspelt". */
export const MAX_DISTANCE = 3;

/** The header cells that name the athletes' column. */
export const NAME_HEADERS = ["nom", "name", "athlete", "athlète", "athletes"];
/** The header cells that name the country column. */
export const COUNTRY_HEADERS = [
  "pays",
  "country",
  "nat",
  "nat.",
  "nation",
  "ctry",
  "nationalite",
  "nationalité",
];

const HEADERS = {
  name: NAME_HEADERS,
  firstName: ["prenom", "prenoms", "first name", "firstname"],
  personalBest: ["pb", "record personnel", "meilleure perf"],
  country: COUNTRY_HEADERS,
  seasonBest: ["sb", "mps", "perf", "season best", "meilleure", "marque"],
};

/** A text compared regardless of accents, case and surrounding spaces. */
export const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** A cell that stands for "no mark": a lone dash. */
const isBlank = (cell: string) => /^[-–—]$/.test(cell);

const isCountry = (cell: string) => /^[A-Z]{3}$/.test(cell);
const isMark = (cell: string) => /^\d+([.:,]\d+)*$/.test(cell);

/**
 * The cells of a pasted table, blank lines left out. The first line tells the separator: a tab,
 * otherwise the more frequent of semicolon and comma. When the paste has tabs, the lines without
 * any (a title such as "60 m Femmes") are left out.
 */
export function readTable(text: string): string[][] {
  const all = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  const lines = all.some((line) => line.includes("\t"))
    ? all.filter((line) => line.includes("\t"))
    : all;
  const first = lines[0] ?? "";
  const separator = first.includes("\t")
    ? "\t"
    : (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0)
      ? ";"
      : ",";
  return lines.map((line) => line.split(separator).map((cell) => cell.trim()));
}

/**
 * Reads a start list pasted from a spreadsheet or a results page: comma, semicolon or tab
 * separated, with or without a header row, columns in any order. Without a header, a three-letter
 * code is the country, a number is the season best and the first other text is the name.
 */
export function parseStartListCsv(text: string): ImportParse {
  const table = readTable(text);
  if (table.length === 0) return { error: "CSV_EMPTY" };

  const header = table[0]!.map(plain);
  const find = (keys: string[]) => header.findIndex((cell) => keys.includes(cell));
  let columns = {
    name: find(HEADERS.name),
    country: find(HEADERS.country),
    seasonBest: find(HEADERS.seasonBest),
    personalBest: find(HEADERS.personalBest),
    firstName: find(HEADERS.firstName),
  };
  let body = table;
  if (columns.name >= 0) {
    body = table.slice(1);
  } else {
    const sample = table[0]!;
    const country = sample.findIndex(isCountry);
    const seasonBest = sample.findIndex((cell, i) => i !== country && isMark(cell));
    const name = sample.findIndex(
      (cell, i) => i !== country && i !== seasonBest && /\p{L}/u.test(cell),
    );
    columns = { name, country, seasonBest, personalBest: -1, firstName: -1 };
  }
  if (columns.name < 0) return { error: "CSV_NO_NAME" };

  const cell = (row: string[], index: number) => {
    const value = index >= 0 ? row[index]?.trim() || null : null;
    return value !== null && isBlank(value) ? null : value;
  };
  const rows = body
    .map((row) => ({
      name: [cell(row, columns.name), cell(row, columns.firstName)].filter(Boolean).join(" "),
      countryCode: cell(row, columns.country)?.toUpperCase() ?? null,
      seasonBest: cell(row, columns.seasonBest),
      personalBest: cell(row, columns.personalBest),
    }))
    .filter((row) => row.name !== "");
  return rows.length === 0 ? { error: "CSV_EMPTY" } : { rows };
}

/** The number of single-letter edits to turn one text into the other. */
export function levenshtein(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length]!;
}

/** A name compared regardless of accents, case, punctuation and word order. */
export const nameKey = (name: string) =>
  plain(name)
    .split(/[^a-z]+/)
    .filter(Boolean)
    .sort()
    .join(" ");

/** The keys of an athlete's name and of the other spellings kept for them. */
export const spellingKeys = ({ name, variants = [] }: Pick<KnownName, "name" | "variants">) =>
  [name, ...variants].map(nameKey);

/** The edits between a name's key and the closest spelling of an athlete. */
export const spellingDistance = (key: string, spellings: string[]) =>
  Math.min(...spellings.map((spelling) => levenshtein(key, spelling)));

/** A text compared word by word, in its order. */
const wordsKey = (text: string) =>
  plain(text)
    .split(/[^a-z]+/)
    .filter(Boolean)
    .join(" ");

/** The key of the surname in capitals; null for two letters, which may be initials (« CJ Ujah »). */
const surnameKey = (name: string) => {
  const key = wordsKey(printedSurname(name) ?? "");
  return key.length > 2 ? key : null;
};

/** What may be the surname of a « First Last » name: its last words, however many. */
const lastWords = (name: string) => {
  const words = name.trim().split(/\s+/);
  return words.slice(1).map((_, i) => wordsKey(words.slice(i + 1).join(" ")));
};

/** A country was read and it is not the athlete's. */
const otherCountry = (athlete: Pick<KnownName, "countryCode">, read: string | null) =>
  Boolean(read) && athlete.countryCode.trim() !== read;

/**
 * The known athletes of the same surname, country and sex, whatever the first name (#2924):
 * « DUPLANTIS Armand » may be « Mondo Duplantis ». A question for the admin, never a link. The
 * capitals tell the surname of the name read; without them, its first or last words may be it. A
 * country or a sex unknown on one side excludes nobody.
 */
export function sameSurname<T extends KnownName>(
  read: { name: string; countryCode: string | null },
  gender: EventGender | null,
  known: T[],
): T[] {
  const printed = surnameKey(read.name);
  const words = read.name.trim().split(/\s+/);
  const surnames = new Set(
    (printed
      ? [printed]
      : [
          ...lastWords(read.name),
          ...words.slice(1).map((_, i) => wordsKey(words.slice(0, i + 1).join(" "))),
        ]
    ).filter(Boolean),
  );
  const sexed = gender === "F" || gender === "M";
  return known.filter((athlete) => {
    if (athlete.team) return false;
    if (otherCountry(athlete, read.countryCode)) return false;
    if (sexed && athlete.gender && athlete.gender !== gender) return false;
    return [...lastWords(athlete.name), surnameKey(athlete.name) ?? ""].some((s) =>
      surnames.has(s),
    );
  });
}

/**
 * Matches each pasted name with the known athletes. An exact name (word order and accents aside),
 * or another spelling kept for the athlete, matches; otherwise the athletes within MAX_DISTANCE
 * edits are the possibilities, then those of the same surname, country and sex (`gender`: the one
 * of the event). Of several holding the same words (« Li Wei », « Wei Li »), the capitals of the
 * name read tell which one it is (#3372), unless that one is not of the country read (#3392). One
 * close name is a match (a misspelt surname); several, the same surname under another first name
 * however close, or the only one of the other sex (#2945) are a choice for the admin (closest
 * first); none means a new athlete.
 */
export function importReport(
  rows: ImportRow[],
  candidates: Candidate[],
  gender: EventGender | null = null,
): ImportLine[] {
  const keyed = candidates.map((athlete) => ({
    athlete,
    keys: spellingKeys(athlete),
    // The same for the database, which would refuse to create them: « Sørensen », « Sorensen ».
    written: [athlete.name, ...(athlete.variants ?? [])].map(catalogueKey),
  }));
  const otherSex = (athlete: Candidate) =>
    !athlete.team && oppositeSex(athlete.gender, gender) !== null;
  return rows.map((row): ImportLine => {
    const wanted = nameKey(row.name);
    const close = keyed
      .map((c) => ({
        ...c,
        distance: c.written.includes(catalogueKey(row.name)) ? 0 : spellingDistance(wanted, c.keys),
      }))
      .filter((c) => c.distance <= MAX_DISTANCE)
      .sort((a, b) => a.distance - b.distance);
    const exact = close.filter((c) => c.distance === 0 && !otherSex(c.athlete));
    // Several hold the same words: only capitals say their order, without them it stays a question.
    const inOrder =
      exact.length > 1 && printedSurname(row.name) !== null
        ? exact.filter((c) => c.written.includes(catalogueKey(firstLast(row.name))))
        : exact;
    const [first, second] = inOrder;
    // The capitals may choose among namesakes against the country read: then the admin does (#3392).
    const doubtful = exact.length > 1 && first && otherCountry(first.athlete, row.countryCode);
    if (first && !second && !doubtful) return { row, status: "matched", athlete: first.athlete };
    const namesakes = sameSurname(row, gender, candidates);
    const choices = [...new Set([...close.map((c) => c.athlete), ...namesakes])];
    if (choices.length === 0) return { row, status: "new" };
    if (choices.length === 1 && namesakes.length === 0 && !otherSex(choices[0]!)) {
      return { row, status: "matched", athlete: choices[0]! };
    }
    return { row, status: "ambiguous", choices };
  });
}

/**
 * The name read, when an admin linked it to this athlete and no spelling known for them says it:
 * kept with the athlete, it is recognised at the next import (#2924). Null when there is nothing to keep.
 */
export const newSpelling = (read: string, athlete: Pick<KnownName, "name" | "variants">) =>
  spellingKeys(athlete).includes(nameKey(read)) ? null : read;

/** The address of a new athlete: "Gémima Joseph" → "gemima-joseph". */
export function athleteSlug(name: string): string {
  return plain(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
