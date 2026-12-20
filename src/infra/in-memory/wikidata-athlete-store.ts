import type {
  WikidataAthleteRow,
  WikidataAthleteStore,
  WikidataCandidate,
} from "@/application/wikidata-update";
import type { RecordKind } from "@/domain/athlete";
import { WIKIDATA_DISCIPLINES } from "@/domain/wikidata-athlete";

export type InMemoryWikidataAthlete = WikidataAthleteRow & {
  birthDate: string | null;
  wikipediaUrl: string | null;
  candidates: WikidataCandidate[];
};

/** A row of athlete_records, as the fake keeps it. */
export type InMemoryAthleteRecord = {
  athleteId: string;
  discipline: string;
  kind: RecordKind;
  mark: string;
  value: number;
  date: string | null;
  meeting: string | null;
  verified: boolean;
  source: "admin" | "results" | "wikidata" | "world_athletics" | null;
};

/** A row of athlete_record_gaps (#1319): a value read, different from a verified PR. */
export type InMemoryRecordGap = {
  athleteId: string;
  discipline: string;
  mark: string;
  value: number;
  settled: "kept" | "taken" | null;
};

export type InMemoryWikidataAthleteStore = WikidataAthleteStore & {
  athlete(athleteId: string): InMemoryWikidataAthlete;
  records(): InMemoryAthleteRecord[];
  gaps(): InMemoryRecordGap[];
};

const LOWER_IS_BETTER = new Set(
  Object.values(WIKIDATA_DISCIPLINES)
    .filter((d) => d.unit === "time")
    .map((d) => d.name),
);

/**
 * Test double of the WikidataAthleteStore port, with the rules of the admin_wikidata_save_*
 * functions: a link only on an unknown or to_review athlete, identity and records only on the
 * item the athlete is linked to, a PR from Wikidata never over a verified one: a different value
 * is kept as a gap (#1319), a kept one opens again only when the value read changes; never over a
 * World Athletics one (#1392).
 */
export function createInMemoryWikidataAthleteStore(seed: {
  athletes: (Pick<WikidataAthleteRow, "athleteId" | "name" | "countryCode" | "gender"> &
    Partial<InMemoryWikidataAthlete>)[];
  records?: InMemoryAthleteRecord[];
  gaps?: InMemoryRecordGap[];
}): InMemoryWikidataAthleteStore {
  const athletes = new Map<string, InMemoryWikidataAthlete>(
    seed.athletes.map((a) => [
      a.athleteId,
      {
        status: "unknown",
        wikidataId: null,
        birthDate: null,
        wikipediaUrl: null,
        candidates: [],
        ...a,
      },
    ]),
  );
  const records = (seed.records ?? []).map((r) => ({ ...r }));
  const gaps = (seed.gaps ?? []).map((g) => ({ ...g }));
  const searchable = (a: InMemoryWikidataAthlete | undefined) =>
    a !== undefined && (a.status === "unknown" || a.status === "to_review");
  const linkedTo = (athleteId: string, wikidataId: string) =>
    athletes.get(athleteId)?.wikidataId === wikidataId;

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
        ({ athleteId, name, countryCode, gender, status, wikidataId }) => ({
          athleteId,
          name,
          countryCode,
          gender,
          status,
          wikidataId,
        }),
      );
    },
    async saveLink(athleteId, wikidataId) {
      const athlete = athletes.get(athleteId);
      if (!searchable(athlete)) return false;
      Object.assign(athlete!, { wikidataId, status: "linked", candidates: [] });
      return true;
    },
    async saveCandidates(athleteId, candidates) {
      const athlete = athletes.get(athleteId);
      if (!searchable(athlete)) return false;
      Object.assign(athlete!, { status: "to_review", candidates: structuredClone(candidates) });
      return true;
    },
    async saveIdentity(athleteId, wikidataId, identity) {
      if (!linkedTo(athleteId, wikidataId)) return false;
      Object.assign(athletes.get(athleteId)!, identity);
      return true;
    },
    async saveRecord(athleteId, wikidataId, record) {
      if (!linkedTo(athleteId, wikidataId)) return false;
      const fields = {
        mark: record.mark,
        value: record.value,
        date: record.date,
        meeting: record.meeting,
        source: "wikidata" as const,
      };
      const row = records.find(
        (r) => r.athleteId === athleteId && r.discipline === record.discipline && r.kind === "pr",
      );
      if (!row) {
        records.push({
          athleteId,
          discipline: record.discipline,
          kind: "pr",
          verified: false,
          ...fields,
        });
        return true;
      }
      if (row.verified) {
        const at = gaps.findIndex(
          (g) => g.athleteId === athleteId && g.discipline === record.discipline,
        );
        const gap = gaps[at];
        if (row.value === record.value) {
          if (gap) gaps.splice(at, 1);
        } else if (!gap) {
          gaps.push({
            athleteId,
            discipline: record.discipline,
            mark: record.mark,
            value: record.value,
            settled: null,
          });
        } else {
          const same = gap.value === record.value;
          Object.assign(gap, { mark: record.mark, value: record.value });
          if (!same) gap.settled = null;
        }
        return false;
      }
      // World Athletics first (#1392): Wikidata only fills what it has not.
      if (row.source === "world_athletics") return false;
      const better = LOWER_IS_BETTER.has(row.discipline)
        ? record.value < row.value
        : record.value > row.value;
      if (row.source === "results" && !better) return false;
      Object.assign(row, fields);
      return true;
    },
  };
}
