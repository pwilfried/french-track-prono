import type { EventGender } from "@/domain/event";
import { formatMark } from "@/domain/discipline";
import { readWikidataAthlete, WIKIDATA_DISCIPLINES } from "@/domain/wikidata-athlete";
import { countryCodesOf, LABEL_LANGUAGES, type WikidataEntity } from "@/domain/wikidata-match";

import { findWikidataMatch, type WikidataSource } from "./wikidata-link";

/** wbgetentities reads at most 50 items a request (docs/decisions/athletes-wikidata.md, 7). */
export const WIKIDATA_READ_BATCH = 50;

export type WikidataStatus = "unknown" | "linked" | "to_review" | "absent";

/** An individual athlete (no relay team), as the weekly update sees them. */
export type WikidataAthleteRow = {
  athleteId: string;
  name: string;
  countryCode: string;
  gender: EventGender;
  status: WikidataStatus;
  wikidataId: string | null;
};

/** An item the admin chooses from (athlete_wikidata_candidates). */
export type WikidataCandidate = {
  wikidataId: string;
  label: string;
  description: string | null;
  birthDate: string | null;
  countryCode: string | null;
};

/** A personal best read on the item, ready to be written as a PR. */
export type WikidataRecord = {
  discipline: string;
  mark: string;
  value: number;
  date: string | null;
  meeting: string | null;
};

/**
 * Port: the athletes and their records, written by the admin_wikidata_save_* functions
 * (migration 20261123140000_athletes_wikidata.sql). Real adapter = Supabase with the
 * service_role key, fake = in memory. Every save answers true when it wrote something: a link
 * already set, an athlete marked absent or a verified record are left alone by the store itself.
 */
export interface WikidataAthleteStore {
  listAthletes(): Promise<WikidataAthleteRow[]>;
  saveLink(athleteId: string, wikidataId: string): Promise<boolean>;
  saveCandidates(athleteId: string, candidates: WikidataCandidate[]): Promise<boolean>;
  saveIdentity(
    athleteId: string,
    wikidataId: string,
    identity: { birthDate: string | null; wikipediaUrl: string | null },
  ): Promise<boolean>;
  /** Replaces an unverified PR (unless one of our results is better), never a verified one. */
  saveRecord(athleteId: string, wikidataId: string, record: WikidataRecord): Promise<boolean>;
}

/** What a run did, printed at the end of the workflow. */
export type WikidataUpdateSummary = {
  /** Athletes linked on their own during this run. */
  linked: number;
  /** Linked athletes whose item was read again. */
  refreshed: number;
  /** Athletes sent to the admin with their candidates. */
  toReview: number;
  /** Athletes marked absent: never searched. */
  absent: number;
  /** PRs written from Wikidata. */
  recordsUpdated: number;
};

const LABEL_MAX = 200;
const DESCRIPTION_MAX = 300;

function text(
  values: Record<string, { value: string }> | undefined,
  languages: readonly string[],
): string | null {
  for (const language of languages) {
    const value = values?.[language]?.value?.trim();
    if (value) return value;
  }
  return null;
}

const UNITS = new Map(Object.values(WIKIDATA_DISCIPLINES).map((d) => [d.name, d.unit]));

/** French first: the back-office and the athlete page are in French. */
const FRENCH_FIRST = ["fr", ...LABEL_LANGUAGES.filter((language) => language !== "fr")];

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let start = 0; start < items.length; start += size)
    out.push(items.slice(start, start + size));
  return out;
}

/**
 * The weekly update (step 3 of docs/decisions/athletes-wikidata.md, #1193).
 *   - linked athletes: their items read again by batches of 50; birth date, Wikipedia link and
 *     personal bests written;
 *   - unknown athletes: two searches, then a sure link saved on its own (and read at once), or
 *     the athlete sent to review with the candidates; absent and to_review ones are not searched;
 *   - a link once set is never changed here.
 * Nothing is deleted: a failure of Wikidata or of the store stops the run with its error.
 */
export function updateFromWikidata(ports: {
  wikidata: WikidataSource;
  athletes: WikidataAthleteStore;
}) {
  const match = findWikidataMatch({ wikidata: ports.wikidata });

  async function read(ids: string[]): Promise<WikidataEntity[]> {
    const unique = [...new Set(ids)];
    const read: WikidataEntity[] = [];
    for (const batch of chunks(unique, WIKIDATA_READ_BATCH)) {
      read.push(...(await ports.wikidata.getEntities(batch)));
    }
    return read;
  }

  return {
    async execute(): Promise<WikidataUpdateSummary> {
      const summary: WikidataUpdateSummary = {
        linked: 0,
        refreshed: 0,
        toReview: 0,
        absent: 0,
        recordsUpdated: 0,
      };
      const athletes = await ports.athletes.listAthletes();
      /** athlete id → the item read for them, to write identity and records. */
      const items = new Map<string, WikidataEntity>();

      for (const athlete of athletes) {
        if (athlete.status === "absent") summary.absent++;
        if (athlete.status !== "unknown") continue;
        const found = await match.execute(athlete);
        if (found.status === "linked") {
          if (await ports.athletes.saveLink(athlete.athleteId, found.id)) {
            summary.linked++;
            const entity = found.candidates.find((c) => c.id === found.id);
            if (entity) items.set(athlete.athleteId, entity);
          }
          continue;
        }
        const candidates = found.candidates.map((entity): WikidataCandidate => ({
          wikidataId: entity.id,
          label: (text(entity.labels, FRENCH_FIRST) ?? entity.id).slice(0, LABEL_MAX),
          description: text(entity.descriptions, FRENCH_FIRST)?.slice(0, DESCRIPTION_MAX) ?? null,
          birthDate: readWikidataAthlete(entity).birthDate,
          countryCode: countryCodesOf(entity, found.iocCodes)[0] ?? null,
        }));
        if (await ports.athletes.saveCandidates(athlete.athleteId, candidates)) summary.toReview++;
      }

      const linked = athletes.filter((a) => a.status === "linked" && a.wikidataId !== null);
      const byId = new Map((await read(linked.map((a) => a.wikidataId!))).map((e) => [e.id, e]));
      for (const athlete of linked) {
        const entity = byId.get(athlete.wikidataId!);
        // An item deleted or merged: nothing is erased, the admin sees the athlete as before.
        if (!entity) continue;
        items.set(athlete.athleteId, entity);
        summary.refreshed++;
      }

      const readItems = [...items].map(([athleteId, entity]) => ({
        athleteId,
        athlete: readWikidataAthlete(entity),
      }));
      const venueIds = readItems.flatMap(({ athlete }) =>
        athlete.personalBests.flatMap((best) => (best.venueId ? [best.venueId] : [])),
      );
      const venues = new Map(
        (await read(venueIds)).map((venue) => [venue.id, text(venue.labels, FRENCH_FIRST)]),
      );

      for (const { athleteId, athlete } of readItems) {
        const saved = await ports.athletes.saveIdentity(athleteId, athlete.id, {
          birthDate: athlete.birthDate,
          wikipediaUrl: athlete.wikipediaUrl,
        });
        if (!saved) continue;
        for (const best of athlete.personalBests) {
          const unit = UNITS.get(best.discipline);
          if (!unit) continue;
          const written = await ports.athletes.saveRecord(athleteId, athlete.id, {
            discipline: best.discipline,
            mark: formatMark(best.mark, unit),
            value: best.mark,
            date: best.date,
            meeting: best.venueId ? (venues.get(best.venueId) ?? null) : null,
          });
          if (written) summary.recordsUpdated++;
        }
      }
      return summary;
    },
  };
}
