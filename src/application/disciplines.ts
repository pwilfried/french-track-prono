import { DISCIPLINE_FAMILIES, MARK_UNITS, type Discipline } from "@/domain/discipline";
import { firstChronoMargin, isValidGap, type DisciplineRules } from "@/domain/discipline-rules";

import {
  isValidRange,
  suggestedRange,
  type MarkRange,
  type MarksOnFile,
} from "@/domain/mark-range";

import { UseCaseError } from "./errors";

/**
 * The tolerance and the « Chrono » margin of a discipline, or of its whole family (#1320), and the
 * plausible marks of the discipline alone (#2379); without `markRange`, they stay.
 */
export type DisciplineRulesChange = DisciplineRules & {
  name: string;
  wholeFamily: boolean;
  markRange?: MarkRange;
};

/** A discipline the admin adds: it starts with the plausible marks of its family. */
export type NewDiscipline = Omit<Discipline, "markRange">;

/** What the results and the records on file say of a discipline (#2379). */
export type DisciplineFigures = {
  name: string;
  /** How many events are on it. */
  events: number;
  /** Something names it: an event, an athlete, a player… It then stays. */
  used: boolean;
  /** Its marks on file, typos set aside; null without any. */
  marks: MarksOnFile | null;
  /** The results of this month under and over its plausible marks. */
  outThisMonth: { below: number; above: number };
};

/** Port: disciplines. Real adapter = Supabase, fake = in memory. */
export interface DisciplineRepository {
  /** Every discipline, in any order. */
  list(): Promise<Discipline[]>;
  /**
   * Changes the rules of a discipline (admin only), in one line of the history whose `undoId`
   * undoes it all. A competition past its first lock keeps its own, like the scale (#1309).
   */
  saveRules(change: DisciplineRulesChange): Promise<{ undoId: string } | "not_admin" | "unknown">;
  /** Adds a discipline (admin only); the name is unique, case ignored (#292). */
  create(discipline: NewDiscipline): Promise<"created" | "not_admin" | "exists">;
  /** The figures of every discipline, in any order (admin only, #2379). */
  figures(): Promise<DisciplineFigures[] | "not_admin">;
  /** Deletes a discipline nothing uses (admin only, #2379). */
  remove(name: string): Promise<"removed" | "not_admin" | "unknown" | "in_use">;
}

/** The disciplines by family (sprint first, combined events last), then by name. */
export function listDisciplines(ports: { disciplines: DisciplineRepository }) {
  return {
    async execute(): Promise<Discipline[]> {
      const all = await ports.disciplines.list();
      return all.sort(
        (a, b) =>
          DISCIPLINE_FAMILIES.indexOf(a.family) - DISCIPLINE_FAMILIES.indexOf(b.family) ||
          a.name.localeCompare(b.name, "fr", { numeric: true }),
      );
    },
  };
}

/**
 * The admin sets the tolerance of a predicted mark and the margin of « Chrono » for a discipline,
 * or for its whole family, from the next competition to lock on (#1320); and the plausible marks of
 * the discipline, at once (#2379).
 */
export function setDisciplineRules(ports: {
  disciplines: Pick<DisciplineRepository, "list" | "saveRules">;
}) {
  return {
    async execute(change: DisciplineRulesChange): Promise<{ undoId: string }> {
      const discipline = (await ports.disciplines.list()).find((d) => d.name === change.name);
      if (!discipline) throw new UseCaseError("DISCIPLINE_NOT_FOUND");
      if (!isValidGap(change.tolerance, discipline.unit)) {
        throw new UseCaseError("TOLERANCE_INVALID");
      }
      if (!isValidGap(change.chronoMargin, discipline.unit)) {
        throw new UseCaseError("CHRONO_MARGIN_INVALID");
      }
      if (change.markRange && !isValidRange(change.markRange)) {
        throw new UseCaseError("MARK_RANGE_INVALID");
      }
      const outcome = await ports.disciplines.saveRules(change);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("DISCIPLINE_NOT_FOUND");
      return outcome;
    },
  };
}

/**
 * The admin adds a discipline: name, family, unit, which way is better, tolerance (#292). Its
 * « Chrono » margin starts as the one of its family.
 */
export function createDiscipline(ports: { disciplines: DisciplineRepository }) {
  return {
    async execute(input: {
      name: string;
      family: string;
      unit: string;
      lowerIsBetter: boolean;
      tolerance: number;
    }): Promise<void> {
      const name = input.name.replace(/\s+/g, " ").trim();
      if (name.length < 2 || name.length > 40) throw new UseCaseError("DISCIPLINE_NAME_INVALID");
      const family = DISCIPLINE_FAMILIES.find((f) => f === input.family);
      const unit = MARK_UNITS.find((u) => u === input.unit);
      if (!family || !unit) throw new UseCaseError("DISCIPLINE_NAME_INVALID");
      if (!isValidGap(input.tolerance, unit)) throw new UseCaseError("TOLERANCE_INVALID");
      const outcome = await ports.disciplines.create({
        name,
        family,
        unit,
        lowerIsBetter: input.lowerIsBetter,
        tolerance: input.tolerance,
        chronoMargin: firstChronoMargin(family),
      });
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "exists") throw new UseCaseError("DISCIPLINE_EXISTS");
    },
  };
}

/** What the admin sees of a discipline besides its rules (#2379). */
export type DisciplineReview = {
  events: number;
  used: boolean;
  /** The bounds its marks on file suggest, and how many marks were read; null without enough. */
  suggested: { range: MarkRange; count: number } | null;
  outThisMonth: { below: number; above: number };
};

/** The review of every discipline, by name. */
export function reviewDisciplines(ports: {
  disciplines: Pick<DisciplineRepository, "list" | "figures">;
}) {
  return {
    async execute(): Promise<Map<string, DisciplineReview>> {
      const [list, figures] = await Promise.all([
        ports.disciplines.list(),
        ports.disciplines.figures(),
      ]);
      if (figures === "not_admin") throw new UseCaseError("NOT_ADMIN");
      const unitOf = new Map(list.map((d) => [d.name, d.unit]));
      return new Map(
        figures.flatMap(({ name, marks, ...rest }) => {
          const unit = unitOf.get(name);
          if (!unit) return [];
          const range = marks && suggestedRange(marks, unit);
          const suggested = range ? { range, count: marks.count } : null;
          return [[name, { ...rest, suggested }]];
        }),
      );
    },
  };
}

/** The admin deletes a discipline never used (#2379). */
export function deleteDiscipline(ports: { disciplines: Pick<DisciplineRepository, "remove"> }) {
  return {
    async execute(input: { name: string }): Promise<void> {
      const outcome = await ports.disciplines.remove(input.name);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("DISCIPLINE_NOT_FOUND");
      if (outcome === "in_use") throw new UseCaseError("DISCIPLINE_IN_USE");
    },
  };
}
