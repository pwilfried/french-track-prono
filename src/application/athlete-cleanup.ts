import {
  athleteImportReport,
  parseAthletesCsv,
  type AthleteImportLine,
} from "@/domain/athlete-import";
import type { Discipline } from "@/domain/discipline";

import type {
  AthleteAdminRepository,
  AthleteDuplicate,
  AthleteMergeConflict,
  AthleteUse,
} from "./edit-athlete";
import { UseCaseError } from "./errors";

type Ports = { athletes: AthleteAdminRepository };

/** The report of a paste, against the athletes of now. */
async function report(
  ports: Ports,
  input: { text: string; disciplines: Discipline[] },
): Promise<AthleteImportLine[]> {
  const parsed = parseAthletesCsv(input.text);
  if ("error" in parsed) {
    throw new UseCaseError(
      parsed.error === "CSV_TOO_LONG" ? "ATHLETE_IMPORT_TOO_LONG" : "ATHLETE_IMPORT_EMPTY",
    );
  }
  return athleteImportReport(parsed.rows, await ports.athletes.list(), input.disciplines);
}

/** What a pasted list of athletes would do, line by line (#1214); nothing is created. */
export function previewAthleteImport(ports: Ports) {
  return {
    execute: (input: { text: string; disciplines: Discipline[] }) => report(ports, input),
  };
}

/**
 * Creates the athletes of a paste the admin kept (`create`: the line numbers, from 0). The paste
 * is read again against the athletes of now: a known or invalid line is never created.
 */
export function importAthletes(ports: Ports) {
  return {
    async execute(input: {
      text: string;
      create: number[];
      disciplines: Discipline[];
    }): Promise<number> {
      const lines = await report(ports, input);
      const kept = new Set(input.create);
      const drafts = lines.flatMap((line, i) =>
        kept.has(i) && (line.status === "new" || line.status === "to_confirm") ? [line.draft] : [],
      );
      if (drafts.length === 0) throw new UseCaseError("ATHLETE_IMPORT_NOTHING");
      const created = await ports.athletes.importMany(drafts);
      if (created === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return created;
    },
  };
}

/** Where merging two athletes would put the same athlete twice; empty when the merge can go. */
export function previewAthleteMerge(ports: Ports) {
  return {
    execute: (input: { fromId: string; intoId: string }): Promise<AthleteMergeConflict[]> =>
      ports.athletes.mergeConflicts(input.fromId, input.intoId),
  };
}

/** Which file of a possible duplicate a merge keeps: the most used one; on a tie, the first. */
export function mergeOrder({ a, b }: Pick<AthleteDuplicate, "a" | "b">) {
  return b.entries > a.entries ? { keep: b, drop: a } : { keep: a, drop: b };
}

/** Merges the duplicate `fromId` into `intoId`; returns the slug of the athlete kept. */
export function mergeAthlete(ports: Ports) {
  return {
    async execute(input: { fromId: string; intoId: string }): Promise<string> {
      if (input.fromId === input.intoId) throw new UseCaseError("ATHLETE_MERGE_SAME");
      const outcome = await ports.athletes.merge(input.fromId, input.intoId);
      if (typeof outcome === "object") return outcome.slug;
      throw new UseCaseError(
        outcome === "not_admin"
          ? "NOT_ADMIN"
          : outcome === "same"
            ? "ATHLETE_MERGE_SAME"
            : outcome === "conflict"
              ? "ATHLETE_MERGE_CONFLICT"
              : "ATHLETE_NOT_FOUND",
      );
    },
  };
}

/** What keeps an athlete from being deleted; empty when « Supprimer » can be offered. */
export function athleteUses(ports: Ports) {
  return {
    execute: (input: { athleteId: string }): Promise<AthleteUse[]> =>
      ports.athletes.uses(input.athleteId),
  };
}

/** Deletes an athlete never used. */
export function deleteAthlete(ports: Ports) {
  return {
    async execute(input: { athleteId: string }): Promise<void> {
      const outcome = await ports.athletes.remove(input.athleteId);
      if (outcome === "saved") return;
      throw new UseCaseError(
        outcome === "not_admin"
          ? "NOT_ADMIN"
          : outcome === "in_use"
            ? "ATHLETE_IN_USE"
            : "ATHLETE_NOT_FOUND",
      );
    },
  };
}
