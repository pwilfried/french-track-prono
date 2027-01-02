import type { Discipline } from "@/domain/discipline";
import { matchProgram, type KnownAthlete, type MatchedFinal } from "@/domain/program-match";
import { parseProgramPdf, type PdfSkipped } from "@/domain/program-pdf";
import type { PrintedHeading } from "@/domain/program-heading";
import type { CatalogueMarks, ExistingFinal } from "@/domain/program-plan";
import { MAX_FILE_BYTES, MAX_PDF_PAGES } from "@/domain/race-history";
import type { PdfCell } from "@/domain/start-list-marks";

import type { AthleteListItem } from "./edit-athlete";
import { UseCaseError } from "./errors";
import type { DocumentReader } from "./race-history";

/** More lines than this in a start list is not a start list (bounded input, never trusted). */
export const MAX_PROGRAM_LINES = 5000;

/** What the admin gives: a PDF read on the server (never kept), or its pasted text. */
export type ProgramSource = { kind: "pdf"; bytes: Uint8Array } | { kind: "text"; text: string };

/** The preview of a program: nothing is created before the admin confirms. */
export type ProgramPreview = {
  events: MatchedFinal[];
  /** Heats, semi-finals, side races and unreadable rounds, left out (listed, openable). */
  skipped: PdfSkipped[];
  /** The days and the city the PDF prints, compared with the competition's. */
  heading: PrintedHeading;
  /** The finals already created: a new version of the PDF is compared with them. */
  existing: ExistingFinal[];
  /** The PB and SB on file of the known athletes the PDF gives a mark for (#2921). */
  catalogue: CatalogueMarks[];
  /** The relay teams of the catalogue: a country chosen on the preview may name one of them. */
  teams: KnownAthlete[];
};

type Ports = {
  documents: DocumentReader;
  disciplines: { list(): Promise<Discipline[]> };
  athletes: {
    list(): Promise<
      (Pick<AthleteListItem, "athleteId" | "name" | "countryCode"> &
        Partial<Pick<AthleteListItem, "gender" | "team" | "variants">>)[]
    >;
  };
  programs: {
    finals(competition: string): Promise<ExistingFinal[] | "not_admin">;
    /** The PB and SB on file of these athletes, on the surface of the competition. */
    marks(
      competition: string,
      athleteIds: string[],
      disciplines: string[],
    ): Promise<CatalogueMarks[]>;
  };
};

async function readLines(
  source: ProgramSource,
  reader: DocumentReader,
): Promise<string | PdfCell[][]> {
  if (source.kind === "text") return source.text;
  if (source.bytes.length === 0) throw new UseCaseError("PROGRAM_PDF_NO_TEXT");
  if (source.bytes.length > MAX_FILE_BYTES) throw new UseCaseError("PROGRAM_PDF_TOO_LONG");
  const read = await reader.pdfCells(source.bytes, MAX_PDF_PAGES);
  if (read === "too_long") throw new UseCaseError("PROGRAM_PDF_TOO_LONG");
  if (read === "unreadable") throw new UseCaseError("PROGRAM_PDF_UNREADABLE");
  return read;
}

/** The known athletes a line of the program gives a mark for, and the disciplines of these lines. */
function markedAthletes(events: MatchedFinal[]): { ids: string[]; disciplines: string[] } {
  const ids = new Set<string>();
  const disciplines = new Set<string>();
  for (const { discipline, athletes } of events) {
    for (const line of athletes) {
      if (!discipline || line.status === "new") continue;
      if (!line.row.personalBest && !line.row.seasonBest) continue;
      for (const known of line.status === "ambiguous" ? line.choices : [line.athlete]) {
        ids.add(known.athleteId);
      }
      disciplines.add(discipline.name);
    }
  }
  return { ids: [...ids], disciplines: [...disciplines] };
}

/** The admin previews the program of a competition from its start list PDF (or pasted text). */
export function previewProgramPdf(ports: Ports) {
  return {
    async execute(input: {
      competition: string;
      source: ProgramSource;
      /** Countries the admin chose for relay lines without one, "event:line" → code. */
      countries?: Record<string, string>;
    }): Promise<ProgramPreview> {
      const lines = await readLines(input.source, ports.documents);
      const count = typeof lines === "string" ? lines.split("\n").length : lines.length;
      if (count > MAX_PROGRAM_LINES) {
        throw new UseCaseError("PROGRAM_PDF_TOO_LONG");
      }
      const parsed = parseProgramPdf(lines);
      if ("error" in parsed) {
        throw new UseCaseError(
          parsed.error === "PDF_NO_TEXT" ? "PROGRAM_PDF_NO_TEXT" : "PROGRAM_PDF_NO_EVENT",
        );
      }
      const [disciplines, athletes, existing] = await Promise.all([
        ports.disciplines.list(),
        ports.athletes.list(),
        ports.programs.finals(input.competition),
      ]);
      if (existing === "not_admin") throw new UseCaseError("NOT_ADMIN");
      const events = matchProgram(
        parsed.finals,
        disciplines.map((d) => ({
          id: d.name,
          name: d.name,
          marks: { unit: d.unit, lowerIsBetter: d.lowerIsBetter, markRange: d.markRange },
        })),
        athletes,
        input.countries,
      );
      const marked = markedAthletes(events);
      return {
        events,
        skipped: parsed.skipped,
        heading: parsed.heading,
        existing,
        catalogue:
          marked.ids.length > 0
            ? await ports.programs.marks(input.competition, marked.ids, marked.disciplines)
            : [],
        teams: athletes.flatMap(({ athleteId, name, countryCode, gender, team }) =>
          team ? [{ athleteId, name, countryCode, gender, team }] : [],
        ),
      };
    },
  };
}
