import type { Discipline } from "@/domain/discipline";
import { matchProgram, type KnownAthlete, type MatchedFinal } from "@/domain/program-match";
import { parseProgramPdf, type PdfSkipped } from "@/domain/program-pdf";
import type { ExistingFinal } from "@/domain/program-plan";
import { suggestDayCuts } from "@/domain/program-time";
import { MAX_FILE_BYTES, MAX_PDF_PAGES } from "@/domain/race-history";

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
  /** Indexes of `events` where a new day probably starts (times start over); asked only if the competition lasts several days. */
  dayCuts: number[];
  /** The finals already created: a new version of the PDF is compared with them. */
  existing: ExistingFinal[];
  /** The relay teams of the catalogue: a country chosen on the preview may name one of them. */
  teams: KnownAthlete[];
};

type Ports = {
  documents: DocumentReader;
  disciplines: { list(): Promise<Discipline[]> };
  athletes: {
    list(): Promise<
      (Pick<AthleteListItem, "athleteId" | "name" | "countryCode"> &
        Partial<Pick<AthleteListItem, "gender" | "team">>)[]
    >;
  };
  programs: { finals(competition: string): Promise<ExistingFinal[] | "not_admin"> };
};

async function readText(source: ProgramSource, reader: DocumentReader): Promise<string> {
  if (source.kind === "text") return source.text;
  if (source.bytes.length === 0) throw new UseCaseError("PROGRAM_PDF_NO_TEXT");
  if (source.bytes.length > MAX_FILE_BYTES) throw new UseCaseError("PROGRAM_PDF_TOO_LONG");
  const read = await reader.pdfLines(source.bytes, MAX_PDF_PAGES);
  if (read === "too_long") throw new UseCaseError("PROGRAM_PDF_TOO_LONG");
  if (read === "unreadable") throw new UseCaseError("PROGRAM_PDF_UNREADABLE");
  return read.map((cells) => cells.join(" ")).join("\n");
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
      const text = await readText(input.source, ports.documents);
      if (text.split("\n").length > MAX_PROGRAM_LINES) {
        throw new UseCaseError("PROGRAM_PDF_TOO_LONG");
      }
      const parsed = parseProgramPdf(text);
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
        disciplines.map((d) => ({ id: d.name, name: d.name })),
        athletes,
        input.countries,
      );
      return {
        events,
        skipped: parsed.skipped,
        dayCuts: suggestDayCuts(parsed.finals.map((f) => f.time)),
        existing,
        teams: athletes.flatMap(({ athleteId, name, countryCode, gender, team }) =>
          team ? [{ athleteId, name, countryCode, gender, team }] : [],
        ),
      };
    },
  };
}
