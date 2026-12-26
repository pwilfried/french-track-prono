import type { RecordKind } from "@/domain/athlete";
import {
  isSureWorldAthleticsMatch,
  worldAthleticsIdsOf,
  type Surface,
  type WorldAthleticsMark,
  type WorldAthleticsPage,
} from "@/domain/world-athletics";

import { UseCaseError } from "./errors";
import { WIKIDATA_READ_BATCH } from "./wikidata-update";
import type { WikidataSource } from "./wikidata-link";

/**
 * Port: the public athlete pages of World Athletics, read only (#1392). Real adapter = the site
 * (one request every 2 s at most, robots.txt obeyed, 429 or 403 stop the run), fake = in memory.
 */
export interface WorldAthleticsSource {
  /** The page of this id, read; null when World Athletics has no athlete behind it. */
  readPage(id: string): Promise<WorldAthleticsPage | null>;
}

/** "absent": the admin said the athlete has no page; never read again. */
export type WorldAthleticsStatus = "unknown" | "linked" | "to_review" | "absent";

/** An individual athlete (no relay team), as the run sees them. */
export type WorldAthleticsAthleteRow = {
  athleteId: string;
  name: string;
  countryCode: string;
  /** Our disciplines of the athlete, to check a link. */
  disciplines: string[];
  status: WorldAthleticsStatus;
  worldAthleticsId: string | null;
  /** The Wikidata item, whose World Athletics id (P1146) proposes the page to link. */
  wikidataId: string | null;
};

/** A page the admin chooses from (athlete_world_athletics_candidates). */
export type WorldAthleticsCandidate = {
  worldAthleticsId: string;
  name: string;
  countryCode: string;
};

/** A PB or an SB read on the page, ready to be written. */
export type WorldAthleticsRecord = Omit<WorldAthleticsMark, "surface"> & {
  kind: Extract<RecordKind, "pr" | "sb">;
  surface: Surface;
};

/**
 * Port: the athletes and their records, written by the admin_wa_save_* functions (migration
 * 20261220170000_athletes_world_athletics.sql, service_role only). Real adapter = Supabase with
 * the service_role key, fake = in memory. Every save answers true when it wrote something: a link
 * already set, a page linked to another athlete or a verified record are left alone by the store.
 */
export interface WorldAthleticsAthleteStore {
  /** Every individual athlete. */
  listAthletes(): Promise<WorldAthleticsAthleteRow[]>;
  saveLink(athleteId: string, worldAthleticsId: string): Promise<boolean>;
  saveCandidates(athleteId: string, candidates: WorldAthleticsCandidate[]): Promise<boolean>;
  /** Never over a verified record (a different value becomes a gap), nor over a better result. */
  saveRecord(
    athleteId: string,
    worldAthleticsId: string,
    record: WorldAthleticsRecord,
  ): Promise<boolean>;
}

/** What a run did, printed at the end of the workflow. */
export type WorldAthleticsUpdateSummary = {
  /** Pages read with an athlete on them. */
  read: number;
  /** Athletes linked on their own during this run. */
  linked: number;
  /** Athletes sent to the admin with the page(s) found. */
  toReview: number;
  /** Athletes with no page to read: no World Athletics id known (Wikidata gives none). */
  withoutPage: number;
  /** Linked athletes whose page has no athlete any more: nothing erased. */
  notFound: number;
  /** PBs and SBs written. */
  recordsWritten: number;
};

/** Pages without an athlete in a row before the run stops: World Athletics changed its pages. */
export const WORLD_ATHLETICS_MISSES_IN_A_ROW = 10;
/** A Wikidata item gives one or two ids (the old IAAF one and the current one): 3 read at most. */
const IDS_PER_ATHLETE = 3;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let start = 0; start < items.length; start += size)
    out.push(items.slice(start, start + size));
  return out;
}

/**
 * A run over World Athletics (#1392, docs/decisions/athletes-world-athletics.md).
 *   - linked athletes first: their page read again, every PB and the SB of `season` written,
 *     indoor and outdoor apart;
 *   - other athletes: the World Athletics ids of their Wikidata item read; a page with the same
 *     name, country and a discipline in common is linked on its own (and its marks written), any
 *     other page found goes to the admin; never a guess;
 *   - a link once set is never changed here; nothing is deleted. A failure of World Athletics,
 *     Wikidata or the store stops the run with its error, and so do 10 pages in a row without
 *     an athlete (WORLD_ATHLETICS_UNREADABLE);
 *   - `onRead` hears the count of pages read as it grows, so a stopped run can still tell it.
 */
export function updateFromWorldAthletics(ports: {
  worldAthletics: WorldAthleticsSource;
  wikidata: WikidataSource;
  athletes: WorldAthleticsAthleteStore;
}) {
  return {
    async execute(input: {
      season: number;
      onRead?: (read: number) => void;
    }): Promise<WorldAthleticsUpdateSummary> {
      const summary: WorldAthleticsUpdateSummary = {
        read: 0,
        linked: 0,
        toReview: 0,
        withoutPage: 0,
        notFound: 0,
        recordsWritten: 0,
      };
      let misses = 0;
      async function read(id: string): Promise<WorldAthleticsPage | null> {
        const page = await ports.worldAthletics.readPage(id);
        if (page) {
          misses = 0;
          summary.read++;
          input.onRead?.(summary.read);
          return page;
        }
        if (++misses >= WORLD_ATHLETICS_MISSES_IN_A_ROW) {
          throw new UseCaseError("WORLD_ATHLETICS_UNREADABLE", {
            cause: `${misses} pages in a row without an athlete`,
          });
        }
        return null;
      }
      async function write(athleteId: string, page: WorldAthleticsPage) {
        const records: WorldAthleticsRecord[] = [
          ...page.personalBests.map((m) => ({ ...m, kind: "pr" as const })),
          ...(page.season === input.season
            ? page.seasonBests.map((m) => ({ ...m, kind: "sb" as const }))
            : []),
        ];
        for (const record of records) {
          if (await ports.athletes.saveRecord(athleteId, page.id, record)) summary.recordsWritten++;
        }
      }

      const athletes = await ports.athletes.listAthletes();
      const linked = athletes.filter((a) => a.status === "linked" && a.worldAthleticsId);
      const unlinked = athletes.filter((a) => a.status === "unknown" || a.status === "to_review");

      // The linked athletes first: a Wikidata failure, later, keeps what they gave.
      for (const athlete of linked) {
        const page = await read(athlete.worldAthleticsId!);
        if (page) await write(athlete.athleteId, page);
        else summary.notFound++;
      }

      const items = [...new Set(unlinked.flatMap((a) => (a.wikidataId ? [a.wikidataId] : [])))];
      const idsOfItem = new Map<string, string[]>();
      for (const batch of chunks(items, WIKIDATA_READ_BATCH)) {
        for (const entity of await ports.wikidata.getEntities(batch)) {
          idsOfItem.set(entity.id, worldAthleticsIdsOf(entity).slice(0, IDS_PER_ATHLETE));
        }
      }
      for (const athlete of unlinked) {
        const ids = (athlete.wikidataId && idsOfItem.get(athlete.wikidataId)) || [];
        const pages: WorldAthleticsPage[] = [];
        for (const id of ids) {
          const page = await read(id);
          if (page && !pages.some((p) => p.id === page.id)) pages.push(page);
        }
        if (pages.length === 0) {
          summary.withoutPage++;
          continue;
        }
        const sure = pages.filter((page) => isSureWorldAthleticsMatch(athlete, page));
        if (sure.length === 1 && (await ports.athletes.saveLink(athlete.athleteId, sure[0].id))) {
          summary.linked++;
          await write(athlete.athleteId, sure[0]);
          continue;
        }
        const candidates = pages.map((page) => ({
          worldAthleticsId: page.id,
          name: page.name,
          countryCode: page.countryCode,
        }));
        if (await ports.athletes.saveCandidates(athlete.athleteId, candidates)) summary.toReview++;
      }
      return summary;
    },
  };
}
