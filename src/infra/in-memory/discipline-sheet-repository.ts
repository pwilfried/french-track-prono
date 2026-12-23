import type {
  DisciplineSheetData,
  DisciplineSheetRepository,
} from "@/application/discipline-sheets";

/** Test double of the DisciplineSheetRepository port: one store, a session per player (#1352). */
export function createInMemoryDisciplineSheetStore(
  sheets: DisciplineSheetData[],
  today = () => new Date().toISOString().slice(0, 10),
) {
  const stored = sheets.map((s) => ({ ...s, records: s.records.map((r) => ({ ...r })) }));
  const copy = (s: DisciplineSheetData): DisciplineSheetData => ({
    ...s,
    records: s.records.map((r) => ({ ...r })),
  });
  return {
    session(options: { isAdmin: boolean }): DisciplineSheetRepository {
      return {
        async list() {
          return stored.map(copy);
        },
        async get(name) {
          const found = stored.find((s) => s.name === name);
          return found ? copy(found) : null;
        },
        async setTexts(name, texts) {
          if (!options.isAdmin) return "not_admin";
          const found = stored.find((s) => s.name === name);
          if (!found) return "unknown";
          found.description = texts.description;
          found.tip = texts.tip;
          return "saved";
        },
        async setRecord(name, record) {
          if (!options.isAdmin) return "not_admin";
          const found = stored.find((s) => s.name === name);
          if (!found) return "unknown";
          found.records = found.records.filter(
            (r) => r.gender !== record.gender || r.scope !== record.scope,
          );
          if (record.mark !== null) {
            found.records.push({
              gender: record.gender,
              scope: record.scope,
              mark: record.mark,
              holder: record.holder,
              year: record.year,
              updatedOn: today(),
            });
          }
          return "saved";
        },
      };
    },
  };
}
