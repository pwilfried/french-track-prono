import { parseMark, type Discipline } from "./discipline";
import type { EventGender } from "./event";
import { eventDiscipline, eventGender, readMeetingLines } from "./race-history";
import { oppositeSex } from "./same-athlete";
import {
  athleteSlug,
  COUNTRY_HEADERS,
  levenshtein,
  MAX_DISTANCE,
  NAME_HEADERS,
  nameKey,
  plain,
  readTable,
  sameSurname,
  spellingDistance,
  spellingKeys,
} from "./start-list-import";

/** Most athletes in one paste: the database creates them in one transaction. */
const MAX_ATHLETE_IMPORT = 500;
/** Longest athlete name. */
const MAX_ATHLETE_NAME = 80;

/** One line of a pasted list of athletes, as typed. */
export type AthleteImportRow = {
  name: string;
  countryCode: string;
  gender: string;
  mainDiscipline: string;
  otherDisciplines: string[];
  pb: string;
  sb: string;
};

type AthleteImportParse = { rows: AthleteImportRow[] } | { error: "CSV_EMPTY" | "CSV_TOO_LONG" };

/** An athlete to create, checked: disciplines and marks in the names of the app. */
export type AthleteDraft = {
  name: string;
  countryCode: string;
  gender: EventGender;
  slug: string;
  disciplines: { discipline: string; isPrimary: boolean }[];
  records: { discipline: string; kind: "pr" | "sb"; mark: string; value: number }[];
};

type AthleteImportProblem =
  | "NAME_MISSING"
  | "NAME_TOO_LONG"
  | "COUNTRY_INVALID"
  | "GENDER_INVALID"
  | "DISCIPLINE_MISSING"
  | "DISCIPLINE_UNKNOWN"
  | "MARK_INVALID";

type Known = {
  athleteId: string;
  slug: string;
  name: string;
  countryCode: string;
  /** The other spellings kept for the athlete. */
  variants?: string[];
  gender?: EventGender;
  team?: boolean;
};

/**
 * One line of the report: invalid, already known (not created), to confirm (created only if the
 * admin says so; `athlete` null when the line repeats an earlier one), or new (created unless the
 * admin skips it).
 */
export type AthleteImportLine =
  | { row: AthleteImportRow; status: "invalid"; problem: AthleteImportProblem }
  | { row: AthleteImportRow; status: "known"; athlete: Known }
  | { row: AthleteImportRow; status: "to_confirm"; athlete: Known | null; draft: AthleteDraft }
  | { row: AthleteImportRow; status: "new"; draft: AthleteDraft };

/** The documented column order, used when the paste has no header. */
const COLUMNS = ["name", "country", "gender", "main", "others", "pb", "sb"] as const;

const HEADERS: Record<(typeof COLUMNS)[number], string[]> = {
  name: NAME_HEADERS,
  country: COUNTRY_HEADERS,
  gender: ["sexe", "sex", "gender", "genre", "categorie"],
  main: ["discipline", "discipline principale", "main discipline", "epreuve", "event"],
  others: ["autres disciplines", "autres", "other disciplines", "others"],
  pb: ["pb", "rp", "record", "personal best", "record personnel"],
  sb: ["sb", "mps", "season best", "meilleure performance de la saison"],
};

/**
 * Reads athletes pasted from a spreadsheet: comma, semicolon or tab separated. With a header row
 * (a cell « Nom »), the columns come in any order; without one, they follow the documented order:
 * name, country, gender, main discipline, other disciplines (separated by « | » or « + »), PB, SB.
 */
export function parseAthletesCsv(text: string): AthleteImportParse {
  const table = readTable(text);
  const header = (table[0] ?? []).map(plain);
  const hasHeader = header.some((cell) => HEADERS.name.map(plain).includes(cell));
  if (!hasHeader && table.length <= MAX_ATHLETE_IMPORT) {
    const fromStartList = readStartList(text);
    if (fromStartList.length > 0) return { rows: fromStartList };
  }
  const index = Object.fromEntries(
    COLUMNS.map((column, i) => [
      column,
      hasHeader ? header.findIndex((cell) => HEADERS[column].map(plain).includes(cell)) : i,
    ]),
  ) as Record<(typeof COLUMNS)[number], number>;
  const body = hasHeader ? table.slice(1) : table;
  if (body.length === 0) return { error: "CSV_EMPTY" };
  if (body.length > MAX_ATHLETE_IMPORT) return { error: "CSV_TOO_LONG" };
  const cell = (row: string[], column: (typeof COLUMNS)[number]) =>
    index[column] >= 0 ? (row[index[column]] ?? "").trim() : "";
  return {
    rows: body.map((row) => ({
      name: cell(row, "name"),
      countryCode: cell(row, "country").toUpperCase(),
      gender: cell(row, "gender"),
      mainDiscipline: cell(row, "main"),
      otherDisciplines: cell(row, "others")
        .split(/[|+]/)
        .map((d) => d.trim())
        .filter(Boolean),
      pb: cell(row, "pb"),
      sb: cell(row, "sb"),
    })),
  };
}

/**
 * The athletes of a start list or a results list pasted as plain text (#1918), read like a
 * meeting import (#1264): « 1 NOM Prénom FRA 9 AUG 1997 13.31 13.38 », under an event title
 * (« 100m Women ») that gives the main discipline and the sex. Titles, heats, headers and
 * rankings are skipped without noise. Empty when the paste is a table (tabs or semicolons) or
 * names no athlete with a country, so the column reader takes over.
 */
function readStartList(text: string): AthleteImportRow[] {
  if (/[\t;]/.test(text)) return [];
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  return readMeetingLines(lines.map((line) => [line]))
    .filter((row) => row.countryCode)
    .map((row) => ({
      name: row.name,
      countryCode: row.countryCode!,
      gender: eventGender(row.event) ?? "",
      mainDiscipline: eventDiscipline(row.event) ?? "",
      otherDisciplines: [],
      pb: row.pb ?? "",
      sb: row.sb ?? "",
    }));
}

const GENDERS: Record<string, EventGender> = {
  f: "F",
  w: "F",
  femme: "F",
  femmes: "F",
  woman: "F",
  women: "F",
  m: "M",
  h: "M",
  homme: "M",
  hommes: "M",
  man: "M",
  men: "M",
  x: "X",
  mixte: "X",
  mixed: "X",
};

/** The athlete a line describes, or why it cannot be created. */
function draftOf(
  row: AthleteImportRow,
  disciplines: Discipline[],
): AthleteDraft | AthleteImportProblem {
  const name = row.name.replace(/\s+/g, " ").trim();
  if (!name || !athleteSlug(name)) return "NAME_MISSING";
  if (name.length > MAX_ATHLETE_NAME) return "NAME_TOO_LONG";
  const countryCode = row.countryCode.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(countryCode)) return "COUNTRY_INVALID";
  const gender = GENDERS[plain(row.gender)];
  if (!gender) return "GENDER_INVALID";
  if (!row.mainDiscipline.trim()) return "DISCIPLINE_MISSING";
  const find = (typed: string) => disciplines.find((d) => plain(d.name) === plain(typed));
  const main = find(row.mainDiscipline);
  const others = row.otherDisciplines.map(find);
  if (!main || others.some((d) => !d)) return "DISCIPLINE_UNKNOWN";
  const records: AthleteDraft["records"] = [];
  for (const kind of ["pr", "sb"] as const) {
    const mark = (kind === "pr" ? row.pb : row.sb).trim();
    if (!mark) continue;
    const value = parseMark(mark, main.unit);
    if (value === null) return "MARK_INVALID";
    records.push({ discipline: main.name, kind, mark, value });
  }
  return {
    name,
    countryCode,
    gender,
    slug: athleteSlug(name),
    disciplines: [
      { discipline: main.name, isPrimary: true },
      ...[...new Set(others.map((d) => d!.name))]
        .filter((d) => d !== main.name)
        .map((discipline) => ({ discipline, isPrimary: false })),
    ],
    records,
  };
}

/**
 * The report of a pasted list, before anything is created. A name within MAX_DISTANCE edits of an
 * athlete of the same country (accents, case and word order aside) is already known; close to an
 * athlete of another country, or to an earlier line of the paste, it is to confirm; so is the same
 * surname, country and sex under another first name (#2924). A man and a woman of the same name are
 * two athletes (#3343): an athlete of the other sex is never « already known », only to confirm.
 */
export function athleteImportReport(
  rows: AthleteImportRow[],
  known: Known[],
  disciplines: Discipline[],
): AthleteImportLine[] {
  const keyed = known.map((athlete) => ({ athlete, keys: spellingKeys(athlete) }));
  const earlier: { key: string; gender: EventGender }[] = [];
  return rows.map((row): AthleteImportLine => {
    const draft = draftOf(row, disciplines);
    if (typeof draft === "string") return { row, status: "invalid", problem: draft };
    const key = nameKey(draft.name);
    const close = keyed
      .map((k) => ({ ...k, distance: spellingDistance(key, k.keys) }))
      .filter((k) => k.distance <= MAX_DISTANCE)
      .sort((a, b) => a.distance - b.distance);
    const repeated = earlier.some(
      (e) => !oppositeSex(e.gender, draft.gender) && levenshtein(key, e.key) <= MAX_DISTANCE,
    );
    earlier.push({ key, gender: draft.gender });
    const compatriots = close.filter((k) => k.athlete.countryCode.trim() === draft.countryCode);
    const sameCountry = compatriots.find(
      ({ athlete }) => athlete.team || !oppositeSex(athlete.gender, draft.gender),
    );
    const namesake = sameSurname(draft, draft.gender, known)[0];
    if (sameCountry && (sameCountry.distance === 0 || !namesake)) {
      return { row, status: "known", athlete: sameCountry.athlete };
    }
    const near = sameCountry?.athlete ?? namesake ?? (compatriots[0] ?? close[0])?.athlete;
    if (near) return { row, status: "to_confirm", athlete: near, draft };
    if (repeated) return { row, status: "to_confirm", athlete: null, draft };
    return { row, status: "new", draft };
  });
}
