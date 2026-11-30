import type {
  AthleteAdminRepository,
  AthleteFile,
  WikidataCandidate,
} from "@/application/edit-athlete";

import { filterAthletes, searchAthletes } from "@/domain/start-list";

/** Test double of the AthleteAdminRepository port: one store, a session per player. */
export function createInMemoryAthleteAdminStore(
  athletes: AthleteFile[],
  /** The candidates of the athletes "to_review", by athlete id. */
  candidates: Record<string, WikidataCandidate[]> = {},
) {
  const waiting = { ...candidates };
  const stored = athletes.map((a) => ({
    ...a,
    disciplines: [...a.disciplines],
    records: [...a.records],
  }));
  const byId = (id: string) => {
    const found = stored.find((a) => a.athleteId === id);
    if (!found) throw new Error(`unknown athlete ${id}`);
    return found;
  };
  const items = () =>
    stored.map(({ athleteId, slug, name, countryCode, gender, disciplines, managerPrice }) => ({
      athleteId,
      slug,
      name,
      countryCode,
      gender,
      disciplines: disciplines.map((d) => d.discipline),
      mainDiscipline: disciplines.find((d) => d.isPrimary)?.discipline ?? null,
      managerPrice,
    }));
  return {
    session(options: { isAdmin: boolean }): AthleteAdminRepository {
      const guard = async (write: () => void) => {
        if (!options.isAdmin) return "not_admin" as const;
        write();
        return "saved" as const;
      };
      return {
        async list() {
          return items();
        },
        async search(input) {
          const all = items();
          const matching = searchAthletes(
            filterAthletes(
              [...all].sort((a, b) => a.name.localeCompare(b.name)),
              input,
            ),
            input.query,
          );
          return { items: matching.slice(0, input.limit), total: matching.length };
        },
        async countries() {
          return [...new Set(stored.map((a) => a.countryCode.trim()))].sort();
        },
        async find(slug) {
          const found = stored.find((a) => a.slug === slug);
          return found ? structuredClone(found) : null;
        },
        async create(fields) {
          if (!options.isAdmin) return "not_admin";
          let slug = fields.slug;
          for (let n = 2; stored.some((a) => a.slug === slug); n++) slug = `${fields.slug}-${n}`;
          const athleteId = `new-${stored.length + 1}`;
          stored.push({
            athleteId,
            slug,
            name: fields.name,
            countryCode: fields.countryCode,
            gender: fields.gender,
            disciplines: [],
            records: [],
            managerPrice: null,
            condition: "fit",
            presence: "sometimes",
            wikidataStatus: "unknown",
            wikidataId: null,
            suggestedDisciplines: [],
          });
          return { athleteId, slug };
        },
        async listToReview() {
          return stored
            .filter((a) => a.wikidataStatus === "to_review")
            .map(({ athleteId, slug, name, countryCode, gender }) => ({
              athleteId,
              slug,
              name,
              countryCode,
              gender,
              candidates: waiting[athleteId] ?? [],
            }));
        },
        async linkWikidata(id, wikidataId) {
          if (!options.isAdmin) return "not_admin";
          if (stored.some((a) => a.athleteId !== id && a.wikidataId === wikidataId)) return "taken";
          Object.assign(byId(id), { wikidataStatus: "linked", wikidataId });
          delete waiting[id];
          return "saved";
        },
        unlinkWikidata: (id) =>
          guard(() => {
            Object.assign(byId(id), { wikidataStatus: "unknown", wikidataId: null });
            delete waiting[id];
          }),
        markAbsentFromWikidata: (id) =>
          guard(() => {
            Object.assign(byId(id), { wikidataStatus: "absent", wikidataId: null });
            delete waiting[id];
          }),
        update: (id, fields) => guard(() => Object.assign(byId(id), fields)),
        setPrice: (id, price) => guard(() => (byId(id).managerPrice = price)),
        setManagerProfile: (id, profile) => guard(() => Object.assign(byId(id), profile)),
        setDiscipline: (id, discipline, isPrimary) =>
          guard(() => {
            const athlete = byId(id);
            if (isPrimary) athlete.disciplines.forEach((d) => (d.isPrimary = false));
            athlete.disciplines = athlete.disciplines.filter((d) => d.discipline !== discipline);
            athlete.disciplines.push({ discipline, isPrimary });
          }),
        removeDiscipline: (id, discipline) =>
          guard(() => {
            const athlete = byId(id);
            athlete.disciplines = athlete.disciplines.filter((d) => d.discipline !== discipline);
          }),
        setRecord: (id, record) =>
          guard(() => {
            const athlete = byId(id);
            athlete.records = athlete.records.filter(
              (r) => !(r.discipline === record.discipline && r.kind === record.kind),
            );
            if (record.mark) {
              athlete.records.push({
                discipline: record.discipline,
                kind: record.kind,
                mark: record.mark,
                date: record.date,
                meeting: null,
              });
            }
          }),
      };
    },
  };
}
