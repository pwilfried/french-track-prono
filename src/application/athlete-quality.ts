import type { AthleteAdminRepository, AthleteQuality } from "./edit-athlete";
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
