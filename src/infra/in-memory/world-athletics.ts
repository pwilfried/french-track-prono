import type {
  WorldAthleticsAthleteRow,
  WorldAthleticsAthleteStore,
  WorldAthleticsCandidate,
  WorldAthleticsSource,
} from "@/application/world-athletics-update";
import type { RecordKind } from "@/domain/athlete";
import {
  WORLD_ATHLETICS_DISCIPLINES,
  type Surface,
  type WorldAthleticsPage,
} from "@/domain/world-athletics";

/** Test double of the WorldAthleticsSource port: the pages it holds, by id; null otherwise. */
export function createInMemoryWorldAthleticsSource(
  pages: WorldAthleticsPage[],
): WorldAthleticsSource & { reads(): string[] } {
  const byId = new Map(pages.map((page) => [page.id, structuredClone(page)]));
  const reads: string[] = [];
  return {
    reads: () => [...reads],
    async readPage(id) {
      reads.push(id);
      const page = byId.get(id);
      return page ? structuredClone(page) : null;
    },
  };
}

export type InMemoryWorldAthlete = WorldAthleticsAthleteRow & {
  candidates: WorldAthleticsCandidate[];
};

/** A row of athlete_records with its surface, as this fake keeps it. */
export type InMemorySurfaceRecord = {
  athleteId: string;
  discipline: string;
  kind: Extract<RecordKind, "pr" | "sb">;
  surface: Surface;
  mark: string;
  value: number;
  date: string | null;
  meeting: string | null;
  verified: boolean;
  source: "admin" | "results" | "wikidata" | "world_athletics" | null;
};

/** A row of athlete_record_gaps (#1319) read on World Athletics. */
export type InMemorySurfaceGap = Pick<
  InMemorySurfaceRecord,
  "athleteId" | "discipline" | "kind" | "surface" | "mark" | "value"
> & { settled: "kept" | "taken" | null };

export type InMemoryWorldAthleticsAthleteStore = WorldAthleticsAthleteStore & {
  athlete(athleteId: string): InMemoryWorldAthlete;
  records(): InMemorySurfaceRecord[];
  gaps(): InMemorySurfaceGap[];
};

const UNITS = new Map(Object.values(WORLD_ATHLETICS_DISCIPLINES).map((d) => [d.name, d.unit]));

/**
 * Test double of the WorldAthleticsAthleteStore port, with the rules of the admin_wa_save_*
 * functions: a link only on an athlete not linked yet, to a page no other athlete has; records
 * only on the page the athlete is linked to, and only in a discipline we have; a verified record
 * is never replaced (a different value is kept as a gap), one of our results only when the mark
 * read is better (or, for an SB, from a later year); any other record is replaced.
 */
export function createInMemoryWorldAthleticsAthleteStore(seed: {
  athletes: (Pick<WorldAthleticsAthleteRow, "athleteId" | "name" | "countryCode"> &
    Partial<InMemoryWorldAthlete>)[];
  records?: InMemorySurfaceRecord[];
  /** The disciplines of the base; by default every one World Athletics maps to. */
  disciplines?: string[];
}): InMemoryWorldAthleticsAthleteStore {
  const athletes = new Map<string, InMemoryWorldAthlete>(
    seed.athletes.map((a) => [
      a.athleteId,
      {
        disciplines: [],
        status: "unknown",
        worldAthleticsId: null,
        wikidataId: null,
        candidates: [],
        ...a,
      },
    ]),
  );
  const records = (seed.records ?? []).map((r) => ({ ...r }));
  const gaps: InMemorySurfaceGap[] = [];
  const disciplines = new Set(seed.disciplines ?? UNITS.keys());
  const linkable = (a: InMemoryWorldAthlete | undefined) =>
    a !== undefined && (a.status === "unknown" || a.status === "to_review");

  return {
    athlete(athleteId) {
      return structuredClone(athletes.get(athleteId)!);
    },
    records() {
      return records.map((r) => ({ ...r }));
    },
    gaps() {
      return gaps.map((g) => ({ ...g }));
    },
    async listAthletes() {
      return [...athletes.values()].map(
        ({ athleteId, name, countryCode, disciplines, status, worldAthleticsId, wikidataId }) => ({
          athleteId,
          name,
          countryCode,
          disciplines: [...disciplines],
          status,
          worldAthleticsId,
          wikidataId,
        }),
      );
    },
    async saveLink(athleteId, worldAthleticsId) {
      const athlete = athletes.get(athleteId);
      const taken = [...athletes.values()].some(
        (a) => a.worldAthleticsId === worldAthleticsId && a.athleteId !== athleteId,
      );
      if (taken || !linkable(athlete)) return false;
      Object.assign(athlete!, { worldAthleticsId, status: "linked", candidates: [] });
      return true;
    },
    async saveCandidates(athleteId, candidates) {
      const athlete = athletes.get(athleteId);
      if (!linkable(athlete)) return false;
      Object.assign(athlete!, { status: "to_review", candidates: structuredClone(candidates) });
      return true;
    },
    async saveRecord(athleteId, worldAthleticsId, record) {
      if (athletes.get(athleteId)?.worldAthleticsId !== worldAthleticsId) return false;
      if (!disciplines.has(record.discipline)) return false;
      const same = (r: { athleteId: string; discipline: string; kind: string; surface: string }) =>
        r.athleteId === athleteId &&
        r.discipline === record.discipline &&
        r.kind === record.kind &&
        r.surface === record.surface;
      const fields = {
        mark: record.mark,
        value: record.value,
        date: record.date,
        meeting: record.meeting,
        source: "world_athletics" as const,
      };
      const row = records.find(same);
      if (!row) {
        records.push({
          athleteId,
          discipline: record.discipline,
          kind: record.kind,
          surface: record.surface,
          verified: false,
          ...fields,
        });
        return true;
      }
      if (row.verified) {
        const at = gaps.findIndex(same);
        if (row.value === record.value) {
          if (at >= 0) gaps.splice(at, 1);
        } else if (at < 0) {
          gaps.push({
            athleteId,
            discipline: record.discipline,
            kind: record.kind,
            surface: record.surface,
            mark: record.mark,
            value: record.value,
            settled: null,
          });
        } else {
          const gap = gaps[at];
          if (gap.value !== record.value) gap.settled = null;
          Object.assign(gap, { mark: record.mark, value: record.value });
        }
        return false;
      }
      if (row.source === "results") {
        const better =
          UNITS.get(row.discipline) === "time"
            ? record.value < row.value
            : record.value > row.value;
        const later =
          record.kind === "sb" &&
          (!row.date || !record.date || row.date.slice(0, 4) < record.date.slice(0, 4));
        if (!better && !later) return false;
      }
      Object.assign(row, fields);
      return true;
    },
  };
}
