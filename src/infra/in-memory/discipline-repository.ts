import type { DisciplineFigures, DisciplineRepository } from "@/application/disciplines";
import type { Discipline } from "@/domain/discipline";
import type { MarkRange } from "@/domain/mark-range";

/** What a new discipline starts with here; the database gives the values of its family. */
const FIRST_MARGIN = 0.1;
const FIRST_RANGE: MarkRange = { min: 1, max: 10000 };

/**
 * Test double of the DisciplineRepository port: one store, a session per player. `figures`: what
 * the results say of a discipline, by name; without any, it was never used.
 */
export function createInMemoryDisciplineStore(
  disciplines: Discipline[],
  figures: Record<string, Partial<Omit<DisciplineFigures, "name">>> = {},
) {
  const stored = disciplines.map((d) => ({ ...d }));
  const figuresOf = (name: string): DisciplineFigures => ({
    name,
    events: 0,
    used: false,
    marks: null,
    outThisMonth: { below: 0, above: 0 },
    ...figures[name],
  });
  return {
    session(options: { isAdmin: boolean }): DisciplineRepository {
      return {
        async list() {
          return stored.map((d) => ({ ...d }));
        },
        async saveRules({ name, tolerance, chronoMargin, wholeFamily, markRange }) {
          if (!options.isAdmin) return "not_admin";
          const found = stored.find((d) => d.name === name);
          if (!found) return "unknown";
          for (const d of stored) {
            if (d === found || (wholeFamily && d.family === found.family)) {
              Object.assign(d, { tolerance, chronoMargin });
            }
          }
          if (markRange) found.markRange = { ...markRange };
          return { undoId: crypto.randomUUID() };
        },
        async create(discipline) {
          if (!options.isAdmin) return "not_admin";
          const key = discipline.name.toLowerCase();
          if (stored.some((d) => d.name.toLowerCase() === key)) return "exists";
          stored.push({ ...discipline, chronoMargin: FIRST_MARGIN, markRange: FIRST_RANGE });
          return "created";
        },
        async figures() {
          return options.isAdmin ? stored.map((d) => figuresOf(d.name)) : "not_admin";
        },
        async remove(name) {
          if (!options.isAdmin) return "not_admin";
          const index = stored.findIndex((d) => d.name === name);
          if (index < 0) return "unknown";
          if (figuresOf(name).used) return "in_use";
          stored.splice(index, 1);
          return "removed";
        },
      };
    },
  };
}
