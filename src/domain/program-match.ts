import { firstLast, printedSurname } from "./athlete-name";
import { formatMark, parseMark, type Discipline } from "./discipline";
import { isInRange } from "./mark-range";
import { isNationCode } from "./nation";
import { isParaEvent, titleKey } from "./para-event";
import { eventDiscipline, isWalk } from "./race-history";
import type { PdfAthlete, PdfFinal } from "./program-pdf";
import { relayCountryCode, relayTeamName } from "./relay-country";
import { catalogueKey } from "./same-athlete";
import {
  importReport,
  nameKey,
  newSpelling,
  plain,
  type ImportLine,
  type ImportRow,
} from "./start-list-import";
import { isMastersEvent, isYouthEvent } from "./youth-event";

/** How the marks of a discipline read; without it, no mark of the PDF is kept. */
type MarkRules = Pick<Discipline, "unit" | "lowerIsBetter" | "markRange">;
type KnownDiscipline = { id: string; name: string; marks?: MarkRules };
export type KnownAthlete = {
  athleteId: string;
  name: string;
  /** The other spellings kept for the athlete. */
  variants?: string[];
  countryCode: string;
  /** A relay team (kind "team"); only these match a relay line. */
  team?: boolean;
  gender?: PdfFinal["gender"];
};

/**
 * The name of the base a final's discipline should have. Reuses `eventDiscipline` (English titles to
 * French names) and completes it for relays and the mile. A title the app does not know (a para,
 * youth or masters event, a walk, one event of a combined one: never the ordinary discipline) stays
 * as written: known only once the admin added it.
 */
export function wantedName(final: Pick<PdfFinal, "discipline" | "gender" | "relay">): string {
  const title = final.discipline;
  if (isParaEvent(title) || isYouthEvent(title) || isMastersEvent(title) || isWalk(title)) {
    return title;
  }
  if (final.relay) {
    const relay = plain(title).match(/\b4 ?x ?(100|400)(?!\d)/);
    if (!relay) return title;
    return final.gender === "X" ? `Relais mixte 4x${relay[1]} m` : `Relais 4x${relay[1]} m`;
  }
  if (/^(?:(?:1|one)[ -]?)?mile\b/.test(titleKey(title))) return "Mile";
  return eventDiscipline(title) ?? title;
}

/** "800m", "800 m" and "800 M" are one discipline. */
export function disciplineKey(name: string): string {
  return plain(name)
    .replace(/\s+/g, " ")
    .replace(/^(\d+)\s*m(?:etres?)?\b/, "$1 m");
}

/** One final of the preview, matched against the base. */
export type MatchedFinal = {
  final: PdfFinal;
  /** The known discipline, or null: the admin adds it or leaves the event out, never guessed. */
  discipline: KnownDiscipline | null;
  athletes: ImportLine[];
};

/**
 * The PB and SB of a line, written like the marks of the catalogue (#2921). Null for a mark that
 * cannot be read, out of the plausible marks of the discipline, or a whole number where the
 * discipline has none (the world ranking); an SB better than the PB makes both doubtful.
 */
function readMarks(
  line: PdfAthlete,
  rules: MarkRules | undefined,
): { personalBest: string | null; seasonBest: string | null } {
  const value = (text: string | undefined) => {
    if (!rules || text === undefined) return null;
    if (rules.unit !== "points" && /^\d+$/.test(text)) return null;
    const mark = parseMark(text, rules.unit);
    return mark !== null && isInRange(mark, rules.markRange) ? mark : null;
  };
  const [pb, sb] = [value(line.personalBest), value(line.seasonBest)];
  if (!rules || (pb !== null && sb !== null && isBetter(sb, pb, rules))) {
    return { personalBest: null, seasonBest: null };
  }
  const written = (mark: number | null) => (mark === null ? null : formatMark(mark, rules.unit));
  return { personalBest: written(pb), seasonBest: written(sb) };
}

/** True when the first mark beats the second one. */
export const isBetter = (a: number, b: number, rules: Pick<MarkRules, "lowerIsBetter">) =>
  rules.lowerIsBetter ? a < b : a > b;

/**
 * Matches each final with a known discipline and its athletes with the known ones (same rules as
 * the CSV import: matched, to choose between, or new). An unknown discipline is flagged, not created.
 */
export function matchProgram(
  finals: PdfFinal[],
  disciplines: KnownDiscipline[],
  athletes: KnownAthlete[],
  countries: Record<string, string> = {},
): MatchedFinal[] {
  const nameOf = programNames(finals);
  const byKey = new Map(disciplines.map((d) => [disciplineKey(d.name), d]));
  return finals.map((final, index) => {
    const discipline = byKey.get(disciplineKey(wantedName(final))) ?? null;
    return {
      final,
      discipline,
      athletes: final.relay
        ? matchRelayTeams(final, athletes, index, countries)
        : matchAthletes(final, discipline?.marks, athletes, nameOf),
    };
  });
}

/**
 * The name of each line, « First Last ». Without capitals to tell the surname, it is the one the
 * program prints elsewhere with the same words and country: « Nouveau Zed » is « NOUVEAU Zed ». Two
 * names whose capitals say another order are two athletes (« LI Wei », « WEI Li », #3343).
 */
function programNames(finals: PdfFinal[]): (line: PdfAthlete) => string {
  const words = (a: PdfAthlete) => `${nameKey(a.name)}|${a.countryCode ?? ""}`;
  const lines = finals.filter((f) => !f.relay).flatMap((f) => f.athletes);
  const sure = Map.groupBy(
    lines.filter((a) => printedSurname(a.name) !== null),
    words,
  );
  const all = Map.groupBy(lines, words);
  return (line) => {
    const name = firstLast(line.name);
    if (printedSurname(line.name) !== null || nameKey(line.name) === "") return name;
    const same = sure.get(words(line)) ?? all.get(words(line))!.slice(0, 1);
    const names = same.map((a) => firstLast(a.name));
    return names.some((n) => catalogueKey(n) === catalogueKey(name)) ? name : names[0]!;
  };
}

/**
 * The lines of an individual final, matched on the names as printed: their capitals tell the
 * surname. A code that is no country (#3082) says nothing of the athlete's.
 */
function matchAthletes(
  final: PdfFinal,
  rules: MarkRules | undefined,
  athletes: KnownAthlete[],
  nameOf: (line: PdfAthlete) => string,
): ImportLine[] {
  const rows = final.athletes.map((a): ImportRow => ({
    name: nameOf(a),
    countryCode: a.countryCode,
    ...readMarks(a, rules),
  }));
  const printed = final.athletes.map((a, i) => ({
    ...rows[i]!,
    name: a.name,
    countryCode: a.countryCode && isNationCode(a.countryCode) ? a.countryCode : null,
  }));
  return importReport(printed, athletes, final.gender).map((line, i) => ({
    ...line,
    row: rows[i]!,
  }));
}

/** The events once the admin chose countries: the relay lines matched again, as the server does. */
export function withCountries(
  events: MatchedFinal[],
  athletes: KnownAthlete[],
  countries: Record<string, string>,
): MatchedFinal[] {
  return events.map((event, index) =>
    event.final.relay
      ? { ...event, athletes: matchRelayTeams(event.final, athletes, index, countries) }
      : event,
  );
}

/**
 * A relay line is linked to the team of the base by country code and sex, never by the name written
 * in the PDF (English there, French in the base). A team really absent is created under its French
 * name; an unknown country stays without a code, a point for the admin (never created silently).
 */
function matchRelayTeams(
  final: PdfFinal,
  athletes: KnownAthlete[],
  index: number,
  countries: Record<string, string>,
): ImportLine[] {
  return final.athletes.map((a, j): ImportLine => {
    // The country the admin chose for a line that had none (a code of the list, checked here).
    const chosen = countries[`${index}:${j}`];
    const code = relayCountryCode(a.countryCode, a.name) ?? relayCountryCode(chosen ?? null, "");
    const frenchName = code ? relayTeamName(code) : null;
    if (!code || !frenchName) {
      const row = { name: a.name, countryCode: null, seasonBest: null, personalBest: null };
      return { row, status: "new" };
    }
    const team = athletes.find(
      (k) => k.team === true && k.countryCode === code && k.gender === final.gender,
    );
    const row = {
      name: team?.name ?? frenchName,
      countryCode: code,
      seasonBest: null,
      personalBest: null,
    };
    return team ? { row, status: "matched", athlete: team } : { row, status: "new" };
  });
}

/**
 * A line the admin confirms before anything is created: several known athletes are close, one has
 * the same surname under another first name, or the one found is spelt differently ("Ines Valadie"
 * for "Inès Valadier"), never linked silently.
 */
export function isNearName(line: ImportLine): boolean {
  if (line.status === "ambiguous") return true;
  return line.status === "matched" && newSpelling(line.row.name, line.athlete) !== null;
}
