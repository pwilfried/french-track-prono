import type { EventGender } from "@/domain/event";
import { MAX_START_LIST } from "@/domain/start-list";
import { athleteSlug } from "@/domain/start-list-import";

import type { AthleteListItem } from "./edit-athlete";
import { UseCaseError } from "./errors";
import {
  picksLeaving,
  type StartListOutcome,
  type StartListRepository,
  type StartListResult,
} from "./set-start-list";

/** One line the admin confirmed: a known athlete (`variant`: the name read they linked), or one to add. */
export type ImportEntry =
  | { athleteId: string; seasonBest: string | null; variant?: string }
  | { newAthlete: { name: string; countryCode: string }; seasonBest: string | null };

/** A line of the start list sent to the database: a known athlete, or the new athlete `index`. */
export type StartListImportLine =
  | {
      athleteId: string;
      seasonBest: string | null;
      /** The name read, kept with the athlete: recognised at the next import (#2924). */
      variant?: string;
    }
  | { newIndex: number; seasonBest: string | null };

/** An athlete the import creates; it takes the gender of the event. */
export type StartListNewAthlete = {
  index: number;
  name: string;
  countryCode: string;
  slug: string;
};

/**
 * "invalid": a new athlete is out of bounds (name, country, slug, more than 100), a line is
 * malformed or a spelling to keep is out of bounds; "duplicate": a new athlete is already in the
 * catalogue, or twice in the paste.
 */
export type StartListImportOutcome = StartListOutcome | "invalid" | "duplicate";

/** Port: the start list import. Real adapter = Supabase (one call), fake = in memory. */
export interface StartListImportRepository {
  /**
   * Creates the new athletes and replaces the start list of the event in one go: any refusal
   * leaves no new athlete and the start list unchanged. `confirmed`: see `replace`.
   */
  importList(
    eventId: string,
    lines: StartListImportLine[],
    athletes: StartListNewAthlete[],
    confirmed: string[],
  ): Promise<StartListImportOutcome>;
}

/** Most new athletes one paste creates: the limit of admin_create_athletes, a program PDF apart. */
export const MAX_NEW_ATHLETES = 100;

/** An athlete the pasted names are compared with. */
export type ImportCandidate = Pick<
  AthleteListItem,
  "athleteId" | "name" | "countryCode" | "gender" | "team" | "variants"
>;

/**
 * Who the names of a pasted start list may be: the athletes of both sexes (a file of the other one
 * may be a mistake: a question, not a second file in silence, #3343) and the teams of the event's.
 */
export function listImportCandidates(ports: { athletes: { list(): Promise<ImportCandidate[]> } }) {
  return {
    async execute(input: { gender: EventGender }): Promise<ImportCandidate[]> {
      return (await ports.athletes.list())
        .filter((a) => !a.team || a.gender === input.gender)
        .map(({ athleteId, name, countryCode, gender, team, variants }) => ({
          athleteId,
          name,
          countryCode,
          gender,
          ...(team && { team }),
          ...(variants && { variants }),
        }));
    },
  };
}

/** The bounds of a new athlete's name, as admin_create_athletes checks them. */
const MIN_NAME = 2;
const MAX_NAME = 120;
const FORBIDDEN = /[<>\u0000-\u001f\u007f]/;

const CODES = {
  not_admin: "NOT_ADMIN",
  athlete_in_use: "START_LIST_IN_USE",
  invalid: "IMPORT_ATHLETE_INVALID",
  duplicate: "IMPORT_ATHLETE_DUPLICATE",
} as const;

/**
 * Applies a pasted start list: adds the athletes unknown so far and replaces the start list of
 * the event (same rules as entering it by hand), all or nothing.
 */
export function importStartList(ports: {
  startLists: StartListImportRepository & Pick<StartListRepository, "picks">;
}) {
  return {
    async execute(input: {
      eventId: string;
      entries: ImportEntry[];
      /** The athletes already predicted the admin agreed to take off the list. */
      confirmed?: string[];
    }): Promise<StartListResult> {
      const known = input.entries.flatMap((e) => ("athleteId" in e ? [e.athleteId] : []));
      if (
        input.entries.length === 0 ||
        input.entries.length > MAX_START_LIST ||
        new Set(known).size !== known.length
      ) {
        throw new UseCaseError("START_LIST_INVALID");
      }
      const athletes: StartListNewAthlete[] = [];
      const lines = input.entries.map((entry): StartListImportLine => {
        const seasonBest = entry.seasonBest?.trim() || null;
        if ("athleteId" in entry) {
          const { athleteId, variant } = entry;
          return { athleteId, seasonBest, ...(variant && { variant }) };
        }
        const name = entry.newAthlete.name.replace(/\s+/g, " ").trim();
        const countryCode = entry.newAthlete.countryCode.trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(countryCode) || !name) {
          throw new UseCaseError("IMPORT_COUNTRY_MISSING");
        }
        const slug = athleteSlug(name);
        if (name.length < MIN_NAME || name.length > MAX_NAME || FORBIDDEN.test(name) || !slug) {
          throw new UseCaseError("IMPORT_ATHLETE_INVALID");
        }
        athletes.push({ index: athletes.length, name, countryCode, slug });
        return { newIndex: athletes.length - 1, seasonBest };
      });
      if (athletes.length > MAX_NEW_ATHLETES) throw new UseCaseError("IMPORT_TOO_MANY_NEW");
      const outcome = await ports.startLists.importList(
        input.eventId,
        lines,
        athletes,
        input.confirmed ?? [],
      );
      if (outcome === "to_confirm") return picksLeaving(ports.startLists, input.eventId, known);
      if (outcome !== "saved") throw new UseCaseError(CODES[outcome]);
      return { saved: true };
    },
  };
}
