import { isParaEvent, titleKey } from "./para-event";
import { eventDiscipline, isWalk } from "./race-history";
import type { PdfFinal } from "./program-pdf";
import { relayCountryCode, relayTeamName } from "./relay-country";
import { importReport, nameKey, plain, type ImportLine } from "./start-list-import";
import { isYouthEvent } from "./youth-event";

type KnownDiscipline = { id: string; name: string };
type KnownAthlete = {
  athleteId: string;
  name: string;
  countryCode: string;
  /** A relay team (kind "team"); only these match a relay line. */
  team?: boolean;
  gender?: PdfFinal["gender"];
};

/**
 * The name of the base a final's discipline should have. Reuses `eventDiscipline` (English titles to
 * French names) and completes it for relays and the mile. A title the app does not know (a para
 * or youth event, a walk: never the ordinary discipline) stays as written: known only once the admin added it.
 */
export function wantedName(final: Pick<PdfFinal, "discipline" | "gender" | "relay">): string {
  const title = final.discipline;
  if (isParaEvent(title) || isYouthEvent(title) || isWalk(title)) return title;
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
 * Matches each final with a known discipline and its athletes with the known ones (same rules as
 * the CSV import: matched, to choose between, or new). An unknown discipline is flagged, not created.
 */
export function matchProgram(
  finals: PdfFinal[],
  disciplines: KnownDiscipline[],
  athletes: KnownAthlete[],
  countries: Record<string, string> = {},
): MatchedFinal[] {
  const byKey = new Map(disciplines.map((d) => [disciplineKey(d.name), d]));
  return finals.map((final, index) => ({
    final,
    discipline: byKey.get(disciplineKey(wantedName(final))) ?? null,
    athletes: final.relay
      ? matchRelayTeams(final, athletes, index, countries)
      : importReport(
          final.athletes.map((a) => ({
            name: a.name,
            countryCode: a.countryCode,
            seasonBest: null,
            personalBest: null,
          })),
          athletes,
        ),
  }));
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
 * A line the admin confirms before anything is created: several known athletes are close, or the
 * one found is spelt differently ("Ines Valadie" for "Inès Valadier"), never linked silently.
 */
export function isNearName(line: ImportLine): boolean {
  if (line.status === "ambiguous") return true;
  return line.status === "matched" && nameKey(line.athlete.name) !== nameKey(line.row.name);
}

/**
 * How many entries the program creates for these lines: the plan enters a known athlete (or a new
 * name and country) once, so two lines linked to the same relay team count one.
 */
export function enteredCount(lines: ImportLine[]): number {
  return new Set(
    lines.map((l) =>
      l.status === "matched"
        ? `id:${l.athlete.athleteId}`
        : `new:${nameKey(l.row.name)}|${l.row.countryCode ?? ""}`,
    ),
  ).size;
}
