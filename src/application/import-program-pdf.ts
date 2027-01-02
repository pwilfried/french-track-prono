import { competitionDays, isTimeZone, scheduleProgram } from "@/domain/program-time";
import {
  planDuplicate,
  programPlan,
  type CatalogueMarks,
  type ExistingFinal,
  type ProgramChoices,
  type ProgramDuplicate,
  type ProgramPlan,
} from "@/domain/program-plan";
import { COUNTRY_SKIP } from "@/domain/relay-country";

import { UseCaseError } from "./errors";
import { previewProgramPdf, type ProgramSource } from "./preview-program-pdf";

/** The database refused the program; `duplicate` names what exists already, when it is found. */
export class ProgramDuplicateError extends UseCaseError {
  constructor(readonly duplicate: ProgramDuplicate | null) {
    super("PROGRAM_DUPLICATE");
  }
}

/** What an import wrote. */
export type ProgramImportSummary = {
  created: number;
  updated: number;
  entries: number;
  athletes: number;
};

/**
 * Port: the program of a competition created from its start list PDF (#2057). Real adapter =
 * Supabase (one transaction, admin with the second factor), fake = memory.
 */
export interface ProgramImportRepository {
  /** The finals already created, their entrants and the podiums naming each one. */
  finals(competition: string): Promise<ExistingFinal[] | "not_admin">;
  /**
   * The PB and SB on file of these athletes in these disciplines, on the surface of the competition
   * (indoor or outdoor); no SB of a past year.
   */
  marks(
    competition: string,
    athleteIds: string[],
    disciplines: string[],
  ): Promise<CatalogueMarks[]>;
  /** Writes the plan, all or nothing; the server checks it all again. */
  import(
    competition: string,
    plan: ProgramPlan,
  ): Promise<
    ProgramImportSummary | "not_admin" | "unknown" | "invalid" | "duplicate" | "in_podium"
  >;
  /** « Tout annuler »: the last import, while nobody predicted on what it wrote. */
  undo(competition: string): Promise<"undone" | "not_admin" | "unknown" | "changed">;
}

type CompetitionDates = { startsOn: string; endsOn: string };

type Ports = Parameters<typeof previewProgramPdf>[0] & {
  programs: ProgramImportRepository;
  competitions: { find(slug: string): Promise<CompetitionDates | null> };
};

/** Only the shape of the answers is read here; their meaning is checked by `programPlan`. */
export function readChoices(raw: unknown): ProgramChoices {
  const o = (raw ?? {}) as Record<string, unknown>;
  const ints = (v: unknown) =>
    Array.isArray(v)
      ? v.filter((n): n is number => Number.isInteger(n) && n >= 0).slice(0, 200)
      : [];
  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((s): s is string => typeof s === "string").slice(0, 500) : [];
  const record = <T extends string>(v: unknown, ok: (s: unknown) => s is T) =>
    v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, s]) => ok(s))
            .slice(0, 2000),
        )
      : {};
  return {
    zone: typeof o.zone === "string" ? o.zone.slice(0, 64) : "",
    cuts: ints(o.cuts),
    ignored: ints(o.ignored),
    names: record(o.names, (s): s is string => typeof s === "string"),
    times: record(o.times, (s): s is "keep" | "take" => s === "keep" || s === "take"),
    removed: strings(o.removed),
    countries: record(
      o.countries,
      (s): s is string => s === COUNTRY_SKIP || (typeof s === "string" && s.length <= 3),
    ),
    ...((o.marks === "take" || o.marks === "keep") && { marks: o.marks }),
  };
}

/**
 * The admin creates (or updates) the program of a competition from its start list PDF. The file
 * is read again on the server and never kept; the preview is rebuilt and every answer checked
 * again: nothing the browser sent about the program is trusted.
 */
export function importProgramPdf(ports: Ports) {
  return {
    async execute(input: {
      competition: string;
      source: ProgramSource;
      choices: ProgramChoices;
    }): Promise<ProgramImportSummary> {
      const competition = await ports.competitions.find(input.competition);
      if (!competition) throw new UseCaseError("COMPETITION_NOT_FOUND");
      if (!input.choices.zone || !isTimeZone(input.choices.zone)) {
        throw new UseCaseError("PROGRAM_NOT_SETTLED");
      }
      const preview = await previewProgramPdf(ports).execute({
        competition: input.competition,
        source: input.source,
        countries: input.choices.countries,
      });
      const schedule = scheduleProgram(
        preview.events.map((e) => e.final.time),
        competitionDays(competition.startsOn, competition.endsOn),
        input.choices.cuts,
        input.choices.zone,
      );
      const plan = programPlan(
        input.competition,
        preview.events,
        schedule,
        preview.existing,
        input.choices,
        preview.catalogue,
      );
      if ("error" in plan) throw new UseCaseError(plan.error);
      if (plan.events.length === 0) throw new UseCaseError("PROGRAM_NOTHING_TO_DO");
      const outcome = await ports.programs.import(input.competition, plan);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("COMPETITION_NOT_FOUND");
      if (outcome === "duplicate") {
        const [finals, athletes] = await Promise.all([
          ports.programs.finals(input.competition),
          ports.athletes.list(),
        ]);
        throw new ProgramDuplicateError(
          planDuplicate(plan, finals === "not_admin" ? [] : finals, athletes),
        );
      }
      if (outcome === "in_podium") throw new UseCaseError("PROGRAM_ABSENT_IN_PODIUM");
      if (outcome === "invalid") throw new UseCaseError("PROGRAM_INVALID");
      return outcome;
    },
  };
}

/** « Tout annuler »: the last import of the competition's program, while nobody predicted. */
export function undoProgramImport(ports: { programs: ProgramImportRepository }) {
  return {
    async execute(input: { competition: string }) {
      const outcome = await ports.programs.undo(input.competition);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("PROGRAM_NOTHING_TO_UNDO");
      if (outcome === "changed") throw new UseCaseError("PROGRAM_UNDO_PREDICTED");
    },
  };
}
