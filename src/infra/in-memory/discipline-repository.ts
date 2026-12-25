import type { DisciplineRepository } from "@/application/disciplines";
import type { Discipline } from "@/domain/discipline";

/** Test double of the DisciplineRepository port: one store, a session per player. */
export function createInMemoryDisciplineStore(disciplines: Discipline[]) {
  const stored = disciplines.map((d) => ({ ...d }));
  return {
    session(options: { isAdmin: boolean }): DisciplineRepository {
      return {
        async list() {
          return stored.map((d) => ({ ...d }));
        },
        async saveRules({ name, tolerance, chronoMargin, wholeFamily }) {
          if (!options.isAdmin) return "not_admin";
          const found = stored.find((d) => d.name === name);
          if (!found) return "unknown";
          for (const d of stored) {
            if (d === found || (wholeFamily && d.family === found.family)) {
              Object.assign(d, { tolerance, chronoMargin });
            }
          }
          return { undoId: crypto.randomUUID() };
        },
        async create(discipline) {
          if (!options.isAdmin) return "not_admin";
          const key = discipline.name.toLowerCase();
          if (stored.some((d) => d.name.toLowerCase() === key)) return "exists";
          stored.push({ ...discipline });
          return "created";
        },
      };
    },
  };
}
