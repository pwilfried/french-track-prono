import { isLocked } from "@/domain/championship-game";
import { isDay, parisDay } from "@/domain/competition";
import {
  announce,
  readAnnouncedNames,
  SELECTION_MAX,
  SELECTION_TEXT_MAX,
  type AnnouncementPoints,
  type AnnouncementRules,
  type FrenchAthlete,
  type NameAnswer,
  type PickCounts,
} from "@/domain/national-selection";
import { athleteSlug, newSpelling } from "@/domain/start-list-import";

import { UseCaseError } from "./errors";

/** The real selection of a published « Ma sélection », as the back-office reads it. */
export type NationalSelectionSheet = {
  lockAt: string;
  rules: AnnouncementRules;
  /** Players who made their team, the blocked ones left out. */
  players: number;
  /** Null before the lock: nobody reads a share while the players can still pick. */
  counts: PickCounts["counts"] | null;
  /** Every French athlete a player could pick, by name. */
  french: FrenchAthlete[];
  published: PublishedSelection | null;
};

export type PublishedSelection = SelectionDates & {
  publishedAt: string;
  athletes: { athleteId: string; name: string }[];
};

export type SelectionDates = {
  /** YYYY-MM-DD: the day of this announcement, and of the next one when there is one. */
  announcedOn: string;
  nextOn: string | null;
};

export type NewSelectedAthlete = { name: string; gender: "F" | "M" };

/**
 * Port: the real selection (#2343). Admin with a second factor only. Real adapter = Supabase,
 * fake = in memory.
 */
export interface NationalSelectionRepository {
  /** Null while no « Ma sélection » is published for the competition. */
  find(competitionSlug: string): Promise<NationalSelectionSheet | null>;
  /** Replaces the whole selection with its points; the same one again changes nothing. */
  publish(competitionSlug: string, selection: SelectionDates & AnnouncementPoints): Promise<void>;
  /** Keeps names read as other spellings of known athletes: recognised next time (#2924). */
  keepNames(names: { athleteId: string; name: string }[]): Promise<void>;
  /** Creates French athletes, all or none; a name the app already has is refused. */
  createAthletes(athletes: (NewSelectedAthlete & { slug: string })[]): Promise<void>;
}

type Ports = { selections: NationalSelectionRepository };

/** « La vraie sélection »: null while no game is published; `locked`: it can be entered. */
export function getNationalSelection(ports: Ports) {
  return {
    async execute(input: { competitionSlug: string; now: Date }) {
      const sheet = await ports.selections.find(input.competitionSlug);
      if (!sheet) return null;
      const { lockAt, players, french, published } = sheet;
      const today = parisDay(input.now.toISOString());
      // Back for the next announcement: its day is proposed.
      const next = published?.nextOn && published.nextOn <= today ? published.nextOn : null;
      const dates: SelectionDates = next
        ? { announcedOn: next, nextOn: null }
        : { announcedOn: published?.announcedOn ?? today, nextOn: published?.nextOn ?? null };
      return {
        locked: isLocked(lockAt, input.now),
        lockAt,
        players,
        french,
        published,
        dates,
      };
    },
  };
}

/** « Créer ces athlètes »: French, by the names pasted; they are then recognised. */
export function createSelectedAthletes(ports: Ports) {
  return {
    async execute(input: { athletes: NewSelectedAthlete[] }) {
      // Nothing of the browser is trusted: each name must read as one, whole.
      const names = readAnnouncedNames(input.athletes.map((a) => a.name).join("\n"), []);
      const read = new Set(names.lines.map((line) => line.name));
      if (
        input.athletes.length === 0 ||
        read.size !== input.athletes.length ||
        input.athletes.some((a) => !read.has(a.name) || (a.gender !== "F" && a.gender !== "M"))
      ) {
        throw new UseCaseError("NATIONAL_SELECTION_ATHLETE_INVALID");
      }
      await ports.selections.createAthletes(
        input.athletes.map(({ name, gender }) => ({ name, gender, slug: athleteSlug(name) })),
      );
    },
  };
}

/**
 * « Publier la sélection »: reads the names again, computes the points of each selected athlete
 * and the great absent, and replaces what was published. Refused while a name is to check; the
 * athletes the app does not know are left out.
 */
export function publishNationalSelection(ports: Ports) {
  return {
    async execute(
      input: SelectionDates & {
        competitionSlug: string;
        text: string;
        answers: NameAnswer[];
        now: Date;
      },
    ) {
      const { announcedOn, nextOn } = input;
      const sheet = await ports.selections.find(input.competitionSlug);
      if (!sheet) throw new UseCaseError("NATIONAL_TEAM_NOT_FOUND");
      if (!sheet.counts || !isLocked(sheet.lockAt, input.now)) {
        throw new UseCaseError("NATIONAL_SELECTION_TOO_EARLY");
      }
      if (
        !isDay(announcedOn) ||
        announcedOn < parisDay(sheet.lockAt) ||
        announcedOn > parisDay(input.now.toISOString()) ||
        (nextOn !== null && (!isDay(nextOn) || nextOn <= announcedOn))
      ) {
        throw new UseCaseError("NATIONAL_SELECTION_DATES_INVALID");
      }
      if (input.text.length > SELECTION_TEXT_MAX) {
        throw new UseCaseError("NATIONAL_SELECTION_SIZE_INVALID");
      }
      const { lines, unreadable } = readAnnouncedNames(
        input.text,
        sheet.french,
        input.answers,
        sheet.published?.athletes.map((a) => a.athleteId),
      );
      if (unreadable.length > 0 || lines.some((line) => line.status === "toCheck")) {
        throw new UseCaseError("NATIONAL_SELECTION_TO_CHECK");
      }
      const selected = lines.flatMap((line) =>
        line.status === "recognised" ? [line.athlete.athleteId] : [],
      );
      if (selected.length === 0 || selected.length > SELECTION_MAX) {
        throw new UseCaseError("NATIONAL_SELECTION_SIZE_INVALID");
      }
      await ports.selections.publish(input.competitionSlug, {
        announcedOn,
        nextOn,
        ...announce(sheet.rules, { players: sheet.players, counts: sheet.counts }, selected),
      });
      const names = lines.flatMap((line) =>
        line.status === "recognised" && newSpelling(line.name, line.athlete)
          ? [{ athleteId: line.athlete.athleteId, name: line.name }]
          : [],
      );
      if (names.length === 0) return;
      try {
        await ports.selections.keepNames(names);
      } catch (error) {
        // The selection is published: a name not kept is only asked about again next time (#3344).
        if (!(error instanceof UseCaseError)) throw error;
      }
    },
  };
}
