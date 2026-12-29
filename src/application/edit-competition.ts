import {
  competitionVenue,
  daysBetween,
  isValidCompetition,
  parisToUtc,
  type CompetitionScope,
  type CompetitionVenue,
} from "@/domain/competition";
import { ROUNDS, type Round } from "@/domain/rounds";

import { UseCaseError } from "./errors";

type Outcome = "saved" | "not_admin" | "unknown" | "has_predictions" | "has_result" | "in_express";

/** The longest reason the admin gives to correct a locked event (#1302). */
export const MAX_CORRECTION_REASON = 200;

export type CompetitionFields = {
  name: string;
  scope: CompetitionScope;
  venue: CompetitionVenue;
  city: string | null;
  countryCode: string | null;
  startsOn: string;
  endsOn: string;
};

/** A round an event can lead to (#3048); `chosen`: it does. */
export type NextRound = {
  slug: string;
  round: Round;
  /** ISO 8601, UTC. */
  startsAt: string;
  chosen: boolean;
};

/**
 * Port: corrections in the back-office (#293). Real adapter = Supabase (admin session), fake =
 * memory. Something predicted cannot be deleted, nor an event's round changed (`has_predictions`).
 */
export interface CompetitionEditRepository {
  update(slug: string, fields: CompetitionFields): Promise<"saved" | "not_admin" | "unknown">;
  remove(slug: string): Promise<Outcome>;
  /**
   * An event already locked keeps its lock unless `reopen` (#1207); an event with a result never
   * gets a lock after now (`has_result`). After its lock, its time, round or lock change only with
   * a `reason` (« Corriger une erreur », #1302): `locked` otherwise.
   */
  updateEvent(
    eventSlug: string,
    change: {
      round: Round;
      startsAt: string;
      lockAt: string;
      reopen: boolean;
      reason: string | null;
    },
  ): Promise<Outcome | "locked">;
  removeEvent(eventSlug: string): Promise<Outcome>;
  /**
   * The rounds the event can lead to, by slug: the next ones of its race, none for a final. The only
   * one is chosen by itself (#3048); among several, the admin chooses.
   */
  nextRounds(eventSlug: string): Promise<NextRound[]>;
  /** `unknown`: no such event, or not one of its next rounds. */
  setNextRound(eventSlug: string, next: string): Promise<"saved" | "not_admin" | "unknown">;
  /**
   * Moves every event of a competition by whole days (#1070): each keeps its Paris time, its lock
   * moves with it.
   */
  shiftEvents(slug: string, days: number): Promise<"saved" | "not_admin" | "unknown">;
}

function check(outcome: Outcome | "locked", notFound: "COMPETITION_NOT_FOUND" | "EVENT_NOT_FOUND") {
  if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
  if (outcome === "unknown") throw new UseCaseError(notFound);
  if (outcome === "has_predictions") throw new UseCaseError("HAS_PREDICTIONS");
  if (outcome === "has_result") throw new UseCaseError("EVENT_HAS_RESULT");
  if (outcome === "in_express") throw new UseCaseError("EVENT_IN_EXPRESS");
  if (outcome === "locked") throw new UseCaseError("EVENT_LOCKED");
}

/**
 * The admin corrects a competition: name, kind, venue, place, dates. With `shiftEventsFrom` (the
 * start date before the change, « Décaler aussi les épreuves », #1070), its events move as many
 * days as its start did.
 */
export function editCompetition(ports: { competitions: CompetitionEditRepository }) {
  return {
    async execute(input: {
      slug: string;
      name: string;
      scope: string;
      /** « indoor » or « outdoor »; outdoor when none is given. */
      venue?: string;
      city: string;
      countryCode: string;
      startsOn: string;
      endsOn: string;
      shiftEventsFrom?: string;
    }): Promise<void> {
      const countryCode = input.countryCode.trim().toUpperCase();
      if (
        !isValidCompetition(input) ||
        (countryCode && !/^[A-Z]{3}$/.test(countryCode)) ||
        (input.shiftEventsFrom !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(input.shiftEventsFrom))
      ) {
        throw new UseCaseError("COMPETITION_INVALID");
      }
      check(
        await ports.competitions.update(input.slug, {
          name: input.name.trim(),
          scope: input.scope as CompetitionScope,
          venue: competitionVenue(input.venue) as CompetitionVenue,
          city: input.city.trim() || null,
          countryCode: countryCode || null,
          startsOn: input.startsOn,
          endsOn: input.endsOn,
        }),
        "COMPETITION_NOT_FOUND",
      );
      const days = input.shiftEventsFrom ? daysBetween(input.shiftEventsFrom, input.startsOn) : 0;
      if (days !== 0) {
        check(await ports.competitions.shiftEvents(input.slug, days), "COMPETITION_NOT_FOUND");
      }
    },
  };
}

/** The admin deletes a competition nobody predicted (a mistake), with its events and entries. */
export function deleteCompetition(ports: { competitions: CompetitionEditRepository }) {
  return {
    async execute(input: { slug: string }): Promise<void> {
      check(await ports.competitions.remove(input.slug), "COMPETITION_NOT_FOUND");
    },
  };
}

/**
 * The admin moves an event (time typed in Paris time, predictions locked `lockMinutes` before)
 * or changes its round, as long as nobody predicted it. An event already locked stays locked
 * unless `reopen` (« Rouvrir les pronos », #1207); one with a result is never reopened. After the
 * lock, any change needs a `reason` (« Corriger une erreur », #1302), kept in the admin log.
 */
export function editCompetitionEvent(ports: { competitions: CompetitionEditRepository }) {
  return {
    async execute(input: {
      eventSlug: string;
      round: string;
      localStart: string;
      lockMinutes: number;
      reopen?: boolean;
      /** Why a locked event is corrected; blank is none. */
      reason?: string;
    }): Promise<void> {
      const reason = input.reason?.trim() || null;
      if (
        (reason && reason.length > MAX_CORRECTION_REASON) ||
        !ROUNDS.includes(input.round as Round) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.localStart) ||
        !Number.isInteger(input.lockMinutes) ||
        input.lockMinutes < 0
      ) {
        throw new UseCaseError("EVENT_INVALID");
      }
      const startsAt = parisToUtc(input.localStart);
      check(
        await ports.competitions.updateEvent(input.eventSlug, {
          round: input.round as Round,
          startsAt,
          lockAt: new Date(Date.parse(startsAt) - input.lockMinutes * 60000).toISOString(),
          reopen: input.reopen === true,
          reason,
        }),
        "EVENT_NOT_FOUND",
      );
    },
  };
}

/** The admin deletes an event nobody predicted. */
export function deleteCompetitionEvent(ports: { competitions: CompetitionEditRepository }) {
  return {
    async execute(input: { eventSlug: string }): Promise<void> {
      check(await ports.competitions.removeEvent(input.eventSlug), "EVENT_NOT_FOUND");
    },
  };
}

/** The admin chooses the round a heat or a semi-final leads to, when there are several (#3048). */
export function chooseNextRound(ports: {
  competitions: Pick<CompetitionEditRepository, "setNextRound">;
}) {
  return {
    async execute(input: { eventSlug: string; next: string }): Promise<void> {
      check(await ports.competitions.setNextRound(input.eventSlug, input.next), "EVENT_NOT_FOUND");
    },
  };
}
