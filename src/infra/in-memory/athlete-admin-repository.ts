import type {
  AthleteAdminRepository,
  AthleteSeasonParticipation,
  AthleteFile,
  AthleteMergeConflict,
  AthleteQuality,
  AthleteDuplicate,
  AthleteUse,
  FileRecord,
  RecordGap,
  WikidataCandidate,
} from "@/application/edit-athlete";
import type { WorldAthleticsCandidate } from "@/application/world-athletics-update";

import { UseCaseError } from "@/application/errors";
import { athleteNameKey } from "@/domain/athlete-name-key";
import { filterAthletes, searchAthletes } from "@/domain/start-list";
import type { RaceLevel } from "@/domain/race-history";
import { nameKey } from "@/domain/wikidata-match";

import { keepSpelling } from "./new-athlete";

/** Test double of the AthleteAdminRepository port: one store, a session per player. */
export function createInMemoryAthleteAdminStore(
  athletes: AthleteFile[],
  /** The candidates of the athletes "to_review", by athlete id. */
  candidates: Record<string, WikidataCandidate[]> = {},
  /**
   * Where each athlete is used (#1214), by athlete id: what keeps them from being deleted, and the
   * events and leagues they are in (two athletes in the same one cannot be merged).
   */
  usage: Record<string, { uses: AthleteUse[]; places: AthleteMergeConflict[] }> = {},
  /**
   * What prices a Manager athlete (#1265): the participation by season, the pricing season, and
   * the athletes bought in a league still running (their price is kept), and the races run, which
   * make an athlete eligible to the bulk prices (#2520).
   */
  manager: {
    participation?: AthleteSeasonParticipation[];
    season?: { currentSeason: number; gamesPlayed: number };
    bought?: string[];
    races?: { athleteId: string; level: RaceLevel }[];
  } = {},
  /** The gaps between a manual record and a source (#1319), by athlete id. */
  gaps: Record<string, RecordGap[]> = {},
  /** The race history events by athlete id and the discipline names (#1318, deduced disciplines). */
  history: {
    events?: Record<string, { event: string; races: number }[]>;
    disciplines?: string[];
  } = {},
) {
  const races = [...(manager.races ?? [])];
  const priceable = (athleteId: string) =>
    races.some(
      (r) =>
        r.athleteId === athleteId &&
        ["diamond_league", "championship", "tour_gold"].includes(r.level),
    );
  const batches = new Map<string, { athleteId: string; discipline: string }[]>();
  const priceBatches = new Map<string, { athleteId: string; price: number }[]>();
  const undone = new Set<string>();
  const linkBatches = new Map<string, { athleteId: string; wikidataId: string }[]>();
  const names = history.disciplines ?? [];
  const shows = (athleteId: string, discipline: string) =>
    (history.events?.[athleteId] ?? []).some(
      (e) => e.event.toLowerCase() === discipline.toLowerCase(),
    );
  // As athlete_record_gaps: the record « take » replaced, to put it back on « reopen ».
  const gapRows = Object.entries(gaps).flatMap(([athleteId, list]) =>
    list.map((gap) => ({ athleteId, gap: { ...gap }, previous: null as FileRecord | null })),
  );
  const waiting = { ...candidates };
  // As athlete_world_athletics_candidates: the pages of the athletes "to_review" (#1392).
  const pages: Record<string, WorldAthleticsCandidate[]> = {};
  const used = structuredClone(usage);
  const placesOf = (id: string) => used[id]?.places ?? [];
  const conflicts = (fromId: string, intoId: string) =>
    placesOf(fromId).filter((p) =>
      placesOf(intoId).some((q) => JSON.stringify(p) === JSON.stringify(q)),
    );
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
  const notDuplicates = new Set<string>();
  const pairKey = (x: string, y: string) => [x, y].sort().join("|");
  const duplicatePairs = () =>
    stored.flatMap((x, i) =>
      stored
        .slice(i + 1)
        .filter(
          (y) =>
            x.gender === y.gender &&
            athleteNameKey(x.name) === athleteNameKey(y.name) &&
            !notDuplicates.has(pairKey(x.athleteId, y.athleteId)),
        )
        .map((y) => [x, y] as const),
    );
  const side = (a: (typeof stored)[number]) => ({
    athleteId: a.athleteId,
    slug: a.slug,
    name: a.name,
    countryCode: a.countryCode,
    discipline: a.disciplines[0]?.discipline ?? null,
    fromWikidata: a.wikidataStatus === "linked",
    entries: used[a.athleteId]?.places.filter((p) => p.kind === "event").length ?? 0,
    // The fake only knows whether a prediction names the athlete.
    predictions: used[a.athleteId]?.uses.includes("predictions") ? 1 : 0,
  });
  const qualityIds = (kind: AthleteQuality): Set<string> => {
    const test: Record<
      Exclude<AthleteQuality, "duplicates">,
      (a: (typeof stored)[number]) => boolean
    > = {
      to_link: (a) => a.wikidataStatus === "to_review",
      no_discipline: (a) => a.disciplines.length === 0,
      no_price: (a) => a.managerPrice === null,
      no_record: (a) => !a.records.some((r) => r.kind === "pr"),
    };
    if (kind === "duplicates") {
      return new Set(duplicatePairs().flatMap(([x, y]) => [x.athleteId, y.athleteId]));
    }
    return new Set(stored.filter(test[kind]).map((a) => a.athleteId));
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
    /** What the Wikidata script leaves: a value read, different from a manual record. */
    /** What the World Athletics script leaves: a page to choose for an athlete (#1392). */
    proposeWorldAthleticsPage(athleteId: string, page: WorldAthleticsCandidate) {
      byId(athleteId).worldAthleticsStatus = "to_review";
      (pages[athleteId] ??= []).push({ ...page });
    },
    /** What an import leaves: another spelling the admin linked to the athlete (#2924). */
    keepVariant(athleteId: string, name: string) {
      keepSpelling(stored, athleteId, name);
    },
    addRace(athleteId: string, level: RaceLevel) {
      races.push({ athleteId, level });
    },
    addRecord(athleteId: string, record: FileRecord) {
      byId(athleteId).records.push({ ...record });
    },
    addRecordGap(athleteId: string, gap: RecordGap) {
      gapRows.push({ athleteId, gap: { ...gap }, previous: null });
    },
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
        async qualityCounts() {
          const kinds = [
            "to_link",
            "duplicates",
            "no_discipline",
            "no_price",
            "no_record",
          ] as const;
          return Object.fromEntries(
            kinds.map((k) => [
              k,
              k === "duplicates" ? duplicatePairs().length : qualityIds(k).size,
            ]),
          ) as Record<AthleteQuality, number>;
        },
        async searchByQuality(kind, limit) {
          const ids = qualityIds(kind);
          const all = items()
            .filter((a) => ids.has(a.athleteId))
            .sort((a, b) => a.name.localeCompare(b.name));
          return { items: all.slice(0, limit), total: all.length };
        },
        async nextDuplicate(): Promise<AthleteDuplicate | null> {
          const pairs = duplicatePairs().sort(([a], [b]) => a.name.localeCompare(b.name));
          const first = pairs[0];
          if (!first) return null;
          return {
            remaining: pairs.length,
            sameSpelling: first[0].name === first[1].name,
            a: side(first[0]),
            b: side(first[1]),
          };
        },
        async markNotDuplicate(aId, bId, undo = false) {
          if (!options.isAdmin) return "not_admin";
          if (undo) notDuplicates.delete(pairKey(aId, bId));
          else notDuplicates.add(pairKey(aId, bId));
          return "saved";
        },
        async disciplineEvidence(limit) {
          return stored
            .filter((a) => a.disciplines.length === 0)
            .sort((a, b) => a.athleteId.localeCompare(b.athleteId))
            .flatMap((a) =>
              (history.events?.[a.athleteId] ?? [])
                .filter((e) => names.some((n) => n.toLowerCase() === e.event.toLowerCase()))
                .map((e) => ({ athleteId: a.athleteId, ...e })),
            )
            .filter((e, _, all) => {
              const ids = [...new Set(all.map((x) => x.athleteId))].slice(0, Math.min(limit, 200));
              return ids.includes(e.athleteId);
            });
        },
        async applyDeducedDisciplines(proposals) {
          if (!options.isAdmin) return "not_admin" as const;
          if (new Set(proposals.map((p) => p.athleteId)).size > 200) return "too_many" as const;
          const written: { athleteId: string; discipline: string }[] = [];
          const primaryTaken = new Set<string>();
          for (const p of [...proposals].sort(
            (x, y) => Number(y.isPrimary) - Number(x.isPrimary),
          )) {
            const athlete = stored.find((a) => a.athleteId === p.athleteId);
            const name = names.find((n) => n === p.discipline);
            if (!athlete || !name || !shows(p.athleteId, name)) continue;
            if (athlete.disciplines.length > 0 && !written.some((w) => w.athleteId === p.athleteId))
              continue;
            if (athlete.disciplines.some((d) => d.discipline === name)) continue;
            const isPrimary = !primaryTaken.has(p.athleteId);
            primaryTaken.add(p.athleteId);
            athlete.disciplines.push({ discipline: name, isPrimary });
            written.push({ athleteId: p.athleteId, discipline: name });
          }
          if (written.length === 0) return { batch: null, applied: 0 };
          const batch = `batch-${batches.size + 1}`;
          batches.set(batch, written);
          return { batch, applied: new Set(written.map((w) => w.athleteId)).size };
        },
        async undoDeducedDisciplines(batch) {
          if (!options.isAdmin) return "not_admin" as const;
          const written = batches.get(batch);
          if (!written || undone.has(batch)) return 0;
          undone.add(batch);
          for (const w of written) {
            const athlete = byId(w.athleteId);
            athlete.disciplines = athlete.disciplines.filter((d) => d.discipline !== w.discipline);
          }
          return new Set(written.map((w) => w.athleteId)).size;
        },
        async linkSafeWikidata(links) {
          if (!options.isAdmin) return "not_admin" as const;
          if (links.length > 200) return "too_many" as const;
          const written: { athleteId: string; wikidataId: string }[] = [];
          for (const l of links) {
            const athlete = stored.find((a) => a.athleteId === l.athleteId);
            const only = waiting[l.athleteId];
            const [first] = only ?? [];
            if (
              !athlete ||
              athlete.wikidataStatus !== "to_review" ||
              only?.length !== 1 ||
              first?.wikidataId !== l.wikidataId ||
              first.countryCode?.trim() !== athlete.countryCode.trim() ||
              nameKey(first.label) === "" ||
              nameKey(first.label) !== nameKey(athlete.name) ||
              stored.some((a) => a.wikidataId === l.wikidataId) ||
              written.some((w) => w.wikidataId === l.wikidataId)
            )
              continue;
            Object.assign(athlete, { wikidataStatus: "linked", wikidataId: l.wikidataId });
            delete waiting[l.athleteId];
            written.push(l);
          }
          if (written.length === 0) return { batch: null, applied: 0 };
          const batch = `links-${linkBatches.size + 1}`;
          linkBatches.set(batch, written);
          return { batch, applied: written.length };
        },
        async undoSafeWikidata(batch) {
          if (!options.isAdmin) return "not_admin" as const;
          const written = linkBatches.get(batch);
          if (!written || undone.has(batch)) return 0;
          undone.add(batch);
          let count = 0;
          for (const w of written) {
            const athlete = byId(w.athleteId);
            if (athlete.wikidataId !== w.wikidataId) continue;
            Object.assign(athlete, { wikidataStatus: "unknown", wikidataId: null });
            count++;
          }
          return count;
        },
        async countries() {
          return [...new Set(stored.map((a) => a.countryCode.trim()))].sort();
        },
        async find(slug) {
          const found = stored.find((a) => a.slug === slug);
          if (!found) return null;
          const { variants = [], ...file } = structuredClone(found);
          return { ...file, ...(variants.length > 0 && { variants: variants.sort() }) };
        },
        async pricingFiles() {
          // As the admin_athletes view: empty for a player.
          if (!options.isAdmin) return [];
          return stored.map((a) => ({
            athleteId: a.athleteId,
            slug: a.slug,
            name: a.name,
            countryCode: a.countryCode,
            gender: a.gender,
            managerPrice: a.managerPrice,
            condition: a.condition,
            disciplines: a.disciplines.map((d) => ({ ...d })),
            records: a.records.flatMap(({ discipline, kind, mark, date }) =>
              kind === "pr" || kind === "sb" ? [{ discipline, kind, mark, date }] : [],
            ),
          }));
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
            wikidataStatus: "unknown",
            wikidataId: null,
            worldAthleticsStatus: "unknown",
            worldAthleticsId: null,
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
        async recordGaps(athleteId) {
          // As the row security: a player reads no gap.
          if (!options.isAdmin) return [];
          return gapRows
            .filter((row) => row.athleteId === athleteId)
            .map((row) => ({ ...row.gap }));
        },
        async openRecordGaps() {
          if (!options.isAdmin) return [];
          return gapRows
            .filter((row) => row.gap.settled === null)
            .map((row) => {
              const { athleteId, slug, name, countryCode, gender } = byId(row.athleteId);
              return { ...row.gap, athleteId, slug, name, countryCode, gender };
            });
        },
        async settleRecordGap(athleteId, which, choice) {
          if (!options.isAdmin) return "not_admin";
          const row = gapRows.find(
            (r) =>
              r.athleteId === athleteId &&
              r.gap.discipline === which.discipline &&
              r.gap.kind === which.kind,
          );
          if (!row || (choice === "reopen") === (row.gap.settled === null)) return "unknown";
          const athlete = byId(athleteId);
          const at = athlete.records.findIndex(
            (r) => r.discipline === which.discipline && r.kind === which.kind,
          );
          if (choice === "keep") {
            row.gap.settled = "kept";
          } else if (choice === "take") {
            row.previous = at >= 0 ? { ...athlete.records[at]! } : null;
            const { discipline, kind, mark, date, meeting, source } = row.gap;
            const taken = { discipline, kind, mark, date, meeting, source, verified: false };
            if (at >= 0) athlete.records[at] = taken;
            else athlete.records.push(taken);
            row.gap.settled = "taken";
          } else {
            if (row.gap.settled === "taken" && row.previous && at >= 0) {
              athlete.records[at] = row.previous;
            }
            row.gap.settled = null;
            row.previous = null;
          }
          return "saved";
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
        async listWorldAthleticsToReview() {
          if (!options.isAdmin) return [];
          return stored
            .filter((a) => a.worldAthleticsStatus === "to_review")
            .map(({ athleteId, slug, name, countryCode, gender }) => ({
              athleteId,
              slug,
              name,
              countryCode,
              gender,
              candidates: (pages[athleteId] ?? []).map((p) => ({ ...p })),
            }));
        },
        async linkWorldAthletics(id, worldAthleticsId) {
          if (!options.isAdmin) return "not_admin";
          if (stored.some((a) => a.athleteId !== id && a.worldAthleticsId === worldAthleticsId)) {
            return "taken";
          }
          Object.assign(byId(id), { worldAthleticsStatus: "linked", worldAthleticsId });
          delete pages[id];
          return "saved";
        },
        unlinkWorldAthletics: (id) =>
          guard(() => {
            Object.assign(byId(id), { worldAthleticsStatus: "unknown", worldAthleticsId: null });
            delete pages[id];
          }),
        markAbsentFromWorldAthletics: (id) =>
          guard(() => {
            Object.assign(byId(id), { worldAthleticsStatus: "absent", worldAthleticsId: null });
            delete pages[id];
          }),
        removeVariant: (id, name) =>
          guard(() => {
            byId(id).variants = byId(id).variants?.filter((v) => v !== name);
          }),
        async importMany(drafts) {
          if (!options.isAdmin) return "not_admin";
          for (const draft of drafts) {
            let slug = draft.slug;
            for (let n = 2; stored.some((a) => a.slug === slug); n++) slug = `${draft.slug}-${n}`;
            stored.push({
              athleteId: `new-${stored.length + 1}`,
              slug,
              name: draft.name,
              countryCode: draft.countryCode,
              gender: draft.gender,
              disciplines: draft.disciplines.map((d) => ({ ...d })),
              records: draft.records.map((r) => ({
                discipline: r.discipline,
                kind: r.kind,
                mark: r.mark,
                date: null,
                meeting: null,
                source: "admin",
                verified: false,
              })),
              managerPrice: null,
              condition: "fit",
              wikidataStatus: "unknown",
              wikidataId: null,
              worldAthleticsStatus: "unknown",
              worldAthleticsId: null,
              suggestedDisciplines: [],
            });
          }
          return drafts.length;
        },
        async uses(id) {
          return [...(used[id]?.uses ?? [])];
        },
        async remove(id) {
          if (!options.isAdmin) return "not_admin";
          const index = stored.findIndex((a) => a.athleteId === id);
          if (index < 0) return "unknown";
          if ((used[id]?.uses ?? []).length > 0) return "in_use";
          stored.splice(index, 1);
          return "saved";
        },
        async mergeConflicts(fromId, intoId) {
          return conflicts(fromId, intoId);
        },
        async merge(fromId, intoId) {
          if (!options.isAdmin) return "not_admin";
          if (fromId === intoId) return "same";
          const from = stored.find((a) => a.athleteId === fromId);
          const into = stored.find((a) => a.athleteId === intoId);
          if (!from || !into) return "unknown";
          if (conflicts(fromId, intoId).length > 0) return "conflict";
          const hasMain = into.disciplines.some((d) => d.isPrimary);
          for (const d of from.disciplines) {
            if (into.disciplines.some((own) => own.discipline === d.discipline)) continue;
            into.disciplines.push({ discipline: d.discipline, isPrimary: d.isPrimary && !hasMain });
          }
          for (const r of from.records) {
            if (
              into.records.some((own) => own.discipline === r.discipline && own.kind === r.kind)
            ) {
              continue;
            }
            into.records.push({ ...r });
          }
          if (!into.wikidataId && from.wikidataId) {
            Object.assign(into, { wikidataId: from.wikidataId, wikidataStatus: "linked" });
          }
          // As private.merge_athlete: the page of World Athletics goes with the athlete kept.
          if (!into.worldAthleticsId && from.worldAthleticsId) {
            Object.assign(into, {
              worldAthleticsId: from.worldAthleticsId,
              worldAthleticsStatus: "linked",
            });
          }
          into.managerPrice ??= from.managerPrice;
          for (const name of from.variants ?? []) {
            if (name !== into.name) keepSpelling(stored, intoId, name);
          }
          used[intoId] = {
            uses: [...new Set([...(used[intoId]?.uses ?? []), ...(used[fromId]?.uses ?? [])])],
            places: [...placesOf(intoId), ...placesOf(fromId)],
          };
          delete used[fromId];
          stored.splice(stored.indexOf(from), 1);
          return { slug: into.slug };
        },
        update: (id, fields) => guard(() => Object.assign(byId(id), fields)),
        setPrice: (id, price) => guard(() => (byId(id).managerPrice = price)),
        async participation(athleteId) {
          if (!options.isAdmin) throw new UseCaseError("NOT_ADMIN");
          return (manager.participation ?? []).filter(
            (r) => athleteId === null || r.athleteId === athleteId,
          );
        },
        async pricingSeason() {
          if (!options.isAdmin) throw new UseCaseError("NOT_ADMIN");
          return manager.season ?? { currentSeason: 2026, gamesPlayed: 0 };
        },
        async frozen() {
          if (!options.isAdmin) throw new UseCaseError("NOT_ADMIN");
          return [...(manager.bought ?? [])];
        },
        async priceEligible() {
          if (!options.isAdmin) throw new UseCaseError("NOT_ADMIN");
          return stored.map((a) => a.athleteId).filter(priceable);
        },
        async applyPrices(prices) {
          if (!options.isAdmin) return "not_admin";
          let updated = 0;
          let frozen = 0;
          for (const { athleteId, price } of prices) {
            const athlete = byId(athleteId);
            if (athlete.managerPrice === price || !priceable(athleteId)) continue;
            if (manager.bought?.includes(athleteId)) frozen += 1;
            else {
              athlete.managerPrice = price;
              updated += 1;
            }
          }
          return { updated, frozen };
        },
        async applyProposedPrices(prices) {
          if (!options.isAdmin) return "not_admin" as const;
          if (new Set(prices.map((p) => p.athleteId)).size > 200) return "too_many" as const;
          const written: { athleteId: string; price: number }[] = [];
          for (const { athleteId, price } of prices) {
            const athlete = stored.find((a) => a.athleteId === athleteId);
            if (!athlete || athlete.managerPrice !== null || !priceable(athleteId)) continue;
            if (!Number.isInteger(price) || price < 1 || price > 10000) continue;
            athlete.managerPrice = price;
            written.push({ athleteId, price });
          }
          if (written.length === 0) return { batch: null, applied: 0 };
          const batch = `price-batch-${priceBatches.size + 1}`;
          priceBatches.set(batch, written);
          return { batch, applied: written.length };
        },
        async undoProposedPrices(batch) {
          if (!options.isAdmin) return "not_admin" as const;
          const written = priceBatches.get(batch);
          if (!written || undone.has(batch)) return 0;
          undone.add(batch);
          let removed = 0;
          for (const w of written) {
            const athlete = byId(w.athleteId);
            if (athlete.managerPrice !== w.price || manager.bought?.includes(w.athleteId)) continue;
            athlete.managerPrice = null;
            removed += 1;
          }
          return removed;
        },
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
            // As the database: a mark of a start list PDF sent back unchanged, undated, stays.
            const unchanged = athlete.records.some(
              (r) =>
                r.discipline === record.discipline &&
                r.kind === record.kind &&
                r.source === "start_list" &&
                r.mark === record.mark,
            );
            if (unchanged && !record.date) return;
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
                source: "admin",
                verified: true,
              });
            }
            // As the database: a removed record takes its gap; the value read typed, or a
            // taken gap, clears it.
            for (let i = gapRows.length - 1; i >= 0; i--) {
              const row = gapRows[i]!;
              if (
                row.athleteId === id &&
                row.gap.discipline === record.discipline &&
                row.gap.kind === record.kind &&
                (!record.mark || row.gap.settled === "taken" || row.gap.mark === record.mark)
              ) {
                gapRows.splice(i, 1);
              }
            }
          }),
      };
    },
  };
}
