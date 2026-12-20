import {
  deduceDisciplines,
  MAX_DEDUCED_ATHLETES,
  type DisciplineProposal,
} from "@/domain/athlete-discipline-deduction";
import type { AthleteAdminRepository, AthleteQuality } from "./edit-athlete";
import { safeWikidataLinks, type SafeLink } from "@/domain/wikidata-safe-link";
import { UseCaseError } from "./errors";

type Ports = { athletes: AthleteAdminRepository };

/** The data quality counters and the next possible duplicate, for the athlete list (#1318). */
export function readAthleteQuality(ports: Ports) {
  return {
    async execute() {
      const [counts, duplicate] = await Promise.all([
        ports.athletes.qualityCounts(),
        ports.athletes.nextDuplicate(),
      ]);
      return { counts, duplicate };
    },
  };
}

/** The athletes behind one counter. */
export function listAthletesByQuality(ports: Ports) {
  return {
    execute: (input: { kind: AthleteQuality; limit: number }) =>
      ports.athletes.searchByQuality(input.kind, input.limit),
  };
}

/** "Pas un doublon" (or its undo): the pair is not offered again. */
export function reviewDuplicate(ports: Ports) {
  return {
    async execute(input: { aId: string; bId: string; undo?: boolean }): Promise<void> {
      if (input.aId === input.bId) throw new UseCaseError("ATHLETE_MERGE_SAME");
      const outcome = await ports.athletes.markNotDuplicate(input.aId, input.bId, input.undo);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
    },
  };
}

/** The disciplines the race history shows for athletes without one (#1318); nothing is written. */
export function proposeDeducedDisciplines(
  ports: Ports & { disciplines: { list(): Promise<{ name: string }[]> } },
) {
  return {
    async execute(): Promise<DisciplineProposal[]> {
      const [evidence, disciplines] = await Promise.all([
        ports.athletes.disciplineEvidence(MAX_DEDUCED_ATHLETES),
        ports.disciplines.list(),
      ]);
      return deduceDisciplines(
        evidence,
        disciplines.map((d) => d.name),
      );
    },
  };
}

/**
 * "Prendre les n disciplines déduites": the proposals are worked out again here, never taken from
 * the caller. The batch is what "Annuler" takes back.
 */
export function takeDeducedDisciplines(
  ports: Ports & { disciplines: { list(): Promise<{ name: string }[]> } },
) {
  return {
    async execute(): Promise<{ batch: string | null; applied: number }> {
      const proposals = await proposeDeducedDisciplines(ports).execute();
      if (proposals.length === 0) return { batch: null, applied: 0 };
      const outcome = await ports.athletes.applyDeducedDisciplines(proposals);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "busy") throw new UseCaseError("ATHLETE_DEDUCE_BUSY");
      if (outcome === "too_many") throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return outcome;
    },
  };
}

/** "Annuler" after the deduced disciplines. */
export function undoDeducedDisciplines(ports: Ports) {
  return {
    async execute(input: { batch: string }): Promise<number> {
      const outcome = await ports.athletes.undoDeducedDisciplines(input.batch);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "busy") throw new UseCaseError("ATHLETE_DEDUCE_BUSY");
      return outcome;
    },
  };
}

/** The links that need no choice (#2009); nothing is written. */
export function proposeSafeWikidataLinks(ports: Ports) {
  return {
    async execute(): Promise<SafeLink[]> {
      return safeWikidataLinks(await ports.athletes.listToReview());
    },
  };
}

/**
 * "Relier les n liens sûrs": the links are worked out again here, never taken from the caller.
 * The batch is what "Annuler" takes back.
 */
export function linkSafeWikidata(ports: Ports) {
  return {
    async execute(): Promise<{ batch: string | null; applied: number }> {
      const links = await proposeSafeWikidataLinks(ports).execute();
      if (links.length === 0) return { batch: null, applied: 0 };
      const outcome = await ports.athletes.linkSafeWikidata(links);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "busy") throw new UseCaseError("ATHLETE_LINK_BUSY");
      if (outcome === "too_many") throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return outcome;
    },
  };
}

/** "Annuler" after the safe links. */
export function undoSafeWikidataLinks(ports: Ports) {
  return {
    async execute(input: { batch: string }): Promise<number> {
      const outcome = await ports.athletes.undoSafeWikidata(input.batch);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "busy") throw new UseCaseError("ATHLETE_LINK_BUSY");
      return outcome;
    },
  };
}
