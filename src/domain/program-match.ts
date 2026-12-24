import type { PdfFinal } from "./program-pdf";
import { importReport, plain, type ImportLine } from "./start-list-import";

type KnownDiscipline = { id: string; name: string };
type KnownAthlete = { athleteId: string; name: string; countryCode: string };

/** English field-event names as written in start lists, with the French name kept in the base. */
const FIELD_NAMES: Record<string, string> = {
  "high jump": "saut en hauteur",
  "long jump": "saut en longueur",
  "triple jump": "triple saut",
  "pole vault": "saut a la perche",
  "shot put": "lancer du poids",
  "discus throw": "lancer du disque",
  "javelin throw": "lancer du javelot",
  "hammer throw": "lancer du marteau",
};

/** "800m", "800 m" and "800 M" are one discipline; known English field names become French. */
export function disciplineKey(name: string): string {
  const text = plain(name).replace(/\s+/g, " ");
  const field = FIELD_NAMES[text];
  if (field) return field;
  return text.replace(/^(\d+)\s*m(?:etres?)?\b/, "$1 m").replace(/\s+/g, " ");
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
): MatchedFinal[] {
  const byKey = new Map(disciplines.map((d) => [disciplineKey(d.name), d]));
  return finals.map((final) => ({
    final,
    discipline: byKey.get(disciplineKey(final.discipline)) ?? null,
    athletes: importReport(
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
