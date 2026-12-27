import { cancellationOf, type Cancellation } from "@/domain/event-cancellation";

import { UseCaseError } from "./errors";
import { computeManagerScores, type ManagerScoreRepository } from "./manager-scores";

/** What a cancellation changes, before it (what it would) and after (what it did). */
export type CancellationEffects = {
  /** The players who posed a podium: 0 point each. */
  players: number;
  /** The league jokers given back. */
  jokers: number;
  /** The Manager teams with a starter of the event left without a mark. */
  teams: number;
};

/** What cancelling the rest of a competition changes, before it (#2383). */
export type RestEffects = {
  /** The finals without a result: cancelled. */
  finals: number;
  /** The league jokers given back, over all of them. */
  jokers: number;
  /** The finals left as they are: scored, or already cancelled. */
  unchanged: number;
};

/**
 * Port: a final that did not take place (#2302). Real adapter = Supabase (the admin's session, with
 * the second factor), fake = in memory. The database checks everything again.
 */
export interface EventCancellationRepository {
  effects(eventId: string): Promise<CancellationEffects | "not_admin" | "unknown">;
  /**
   * The podiums stay, nobody scores, the jokers go back to the hands. `invalid`: not a final, or a
   * reason refused.
   */
  cancel(
    eventSlug: string,
    cancellation: Cancellation,
  ): Promise<"cancelled" | "not_admin" | "unknown" | "invalid" | "has_result" | "already">;
  /**
   * Undoes it; a joker played again elsewhere stays there and the lock does not move. An event not
   * cancelled is left as it is.
   */
  restore(eventSlug: string): Promise<"restored" | "not_admin" | "unknown">;
  restEffects(competitionSlug: string): Promise<RestEffects | "not_admin" | "unknown">;
  /**
   * Cancels every final of the competition without a result, all or none, with one reason. Gives how
   * many were cancelled: 0 when none was left.
   */
  cancelRest(
    competitionSlug: string,
    cancellation: Cancellation,
  ): Promise<number | "not_admin" | "unknown" | "invalid">;
}

type Ports = {
  cancellations: EventCancellationRepository;
  scores: ManagerScoreRepository;
  now?: () => Date;
};

const CODES = {
  not_admin: "NOT_ADMIN",
  unknown: "EVENT_NOT_FOUND",
  invalid: "CANCELLATION_INVALID",
  has_result: "CANCELLATION_HAS_RESULT",
  already: "EVENT_CANCELLED",
} as const;

export function getCancellationEffects(ports: Pick<Ports, "cancellations">) {
  return {
    async execute(input: { eventId: string }): Promise<CancellationEffects> {
      const effects = await ports.cancellations.effects(input.eventId);
      if (typeof effects === "string") throw new UseCaseError(CODES[effects]);
      return effects;
    },
  };
}

/**
 * The Manager scores without the event, or with it again: its athletes are forfeits, a substitute
 * comes in (M18). The cancellation is already stored: scores that cannot be computed (the lineups
 * still open, a failed read) do not refuse it, Manager › Points then offers to compute them.
 */
async function scoreManager(ports: Ports, competitionSlug: string | null): Promise<void> {
  if (!competitionSlug) return;
  try {
    await computeManagerScores(ports).execute({ competitionSlug });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
  }
}

/** The admin cancels a final that did not take place, with a reason the players read. */
export function cancelEvent(ports: Ports) {
  return {
    async execute(input: {
      eventSlug: string;
      competitionSlug: string | null;
      reason: string;
      note: string;
    }): Promise<void> {
      const cancellation = cancellationOf(input.reason, input.note);
      if (!cancellation) throw new UseCaseError("CANCELLATION_INVALID");
      const outcome = await ports.cancellations.cancel(input.eventSlug, cancellation);
      if (outcome !== "cancelled") throw new UseCaseError(CODES[outcome]);
      await scoreManager(ports, input.competitionSlug);
    },
  };
}

const REST_CODES = { ...CODES, unknown: "COMPETITION_NOT_FOUND" } as const;

export function getRestEffects(ports: Pick<Ports, "cancellations">) {
  return {
    async execute(input: { competitionSlug: string }): Promise<RestEffects> {
      const effects = await ports.cancellations.restEffects(input.competitionSlug);
      if (typeof effects === "string") throw new UseCaseError(REST_CODES[effects]);
      return effects;
    },
  };
}

/** « Annuler le reste de la compétition » (#2383): gives how many finals were cancelled. */
export function cancelCompetitionRest(ports: Ports) {
  return {
    async execute(input: {
      competitionSlug: string;
      reason: string;
      note: string;
    }): Promise<number> {
      const cancellation = cancellationOf(input.reason, input.note);
      if (!cancellation) throw new UseCaseError("CANCELLATION_INVALID");
      const outcome = await ports.cancellations.cancelRest(input.competitionSlug, cancellation);
      if (typeof outcome === "string") throw new UseCaseError(REST_CODES[outcome]);
      if (outcome === 0) throw new UseCaseError("CANCELLATION_NOTHING_LEFT");
      await scoreManager(ports, input.competitionSlug);
      return outcome;
    },
  };
}

/** « Rétablir l'épreuve »: undoes a cancellation. */
export function restoreEvent(ports: Ports) {
  return {
    async execute(input: { eventSlug: string; competitionSlug: string | null }): Promise<void> {
      const outcome = await ports.cancellations.restore(input.eventSlug);
      if (outcome !== "restored") throw new UseCaseError(CODES[outcome]);
      await scoreManager(ports, input.competitionSlug);
    },
  };
}
