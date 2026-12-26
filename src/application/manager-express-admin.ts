import type { CompetitionVenue } from "@/domain/competition";
import type { DisciplineFamily } from "@/domain/discipline";
import type { ExpressPricingEvent, ExpressStrength } from "@/domain/express-price-suggestion";
import {
  EXPRESS_BOUNDS,
  type ExpressDraft,
  type ExpressProblem,
  expressProblem,
  isExpressPrice,
} from "@/domain/manager-express";

import { type ErrorCode, UseCaseError } from "./errors";

/** A Manager express evening in the back-office list (#2039). */
type ExpressEveningSummary = {
  id: string;
  competitionName: string;
  startsOn: string;
  publishedAt: string | null;
  lockAt: string | null;
};

/** An entrant of an event the admin may keep for the evening, with what prices them (#2513). */
type ExpressEntrant = ExpressStrength & {
  athleteId: string;
  name: string;
  seasonBest: string | null;
};

/** An event of the competition, with its entrants. */
export type ExpressCandidateEvent = Omit<ExpressPricingEvent, "venue"> & {
  eventId: string;
  discipline: string;
  gender: "F" | "M" | "X";
  family: DisciplineFamily | null;
  startsAt: string;
  entrants: ExpressEntrant[];
};

type ExpressPrice = { athleteId: string; price: number };

/** The events of the evening, in order, each with its kept athletes and their prices. */
type ExpressEveningEvents = { eventId: string; prices: ExpressPrice[] }[];

/** An evening as the admin prepares it: its settings, its events and the competition's events. */
export type ExpressEvening = {
  id: string;
  competitionName: string;
  venue: CompetitionVenue;
  budget: number;
  eventCount: number;
  publishedAt: string | null;
  lockAt: string | null;
  events: ExpressEveningEvents;
  candidates: ExpressCandidateEvent[];
};

export type ExpressEveningInput = {
  budget: number;
  eventCount: number;
  events: ExpressEveningEvents;
};

/** Why the database refused a write (the same checks as below, done again there). */
export type ExpressRefusal =
  "not_admin" | "not_found" | "published" | "invalid" | "events" | "athletes" | "late" | "choice";

/**
 * Port: the Manager express evenings of the back-office. Real adapter = Supabase (admin_ functions,
 * admins only), fake = in memory.
 */
export interface ExpressEveningRepository {
  list(): Promise<ExpressEveningSummary[]>;
  get(id: string): Promise<ExpressEvening | null>;
  create(competitionSlug: string): Promise<{ id: string } | "not_admin" | "unknown_competition">;
  save(id: string, input: ExpressEveningInput): Promise<"saved" | ExpressRefusal>;
  publish(id: string): Promise<{ lockAt: string } | ExpressRefusal>;
}

const REFUSALS: Record<ExpressRefusal, ErrorCode> = {
  not_admin: "NOT_ADMIN",
  not_found: "EXPRESS_NOT_FOUND",
  published: "EXPRESS_PUBLISHED",
  invalid: "EXPRESS_INVALID",
  events: "EXPRESS_EVENTS",
  athletes: "EXPRESS_ATHLETES",
  late: "EXPRESS_LATE",
  choice: "EXPRESS_CHOICE",
};

const PROBLEMS: Record<ExpressProblem, ErrorCode> = {
  events: "EXPRESS_EVENTS",
  families: "EXPRESS_FAMILIES",
  athletes: "EXPRESS_ATHLETES",
  late: "EXPRESS_LATE",
  choice: "EXPRESS_CHOICE",
};

const within = (n: number, { min, max }: { min: number; max: number }) =>
  Number.isInteger(n) && n >= min && n <= max;

/** Whether the input keeps to the bounds of an evening (a draft may still be incomplete). */
function isValidInput(input: ExpressEveningInput): boolean {
  const events = input.events.map((e) => e.eventId);
  return (
    within(input.budget, EXPRESS_BOUNDS.budget) &&
    within(input.eventCount, EXPRESS_BOUNDS.events) &&
    input.events.length <= input.eventCount &&
    new Set(events).size === events.length &&
    input.events.every(
      (e) =>
        e.prices.length <= EXPRESS_BOUNDS.athletesPerEvent.max &&
        new Set(e.prices.map((p) => p.athleteId)).size === e.prices.length &&
        e.prices.every((p) => isExpressPrice(p.price)),
    )
  );
}

/** The evening as the domain checks it: each chosen event's family, start and prices. */
export function expressDraft(evening: ExpressEvening): ExpressDraft {
  const byId = new Map(evening.candidates.map((c) => [c.eventId, c]));
  return {
    budget: evening.budget,
    eventCount: evening.eventCount,
    events: evening.events.flatMap((e) => {
      const candidate = byId.get(e.eventId);
      if (!candidate?.family) return [];
      return [
        {
          family: candidate.family,
          startsAt: candidate.startsAt,
          prices: e.prices.map((p) => p.price),
        },
      ];
    }),
  };
}

export function listExpressEvenings(ports: { evenings: ExpressEveningRepository }) {
  return { execute: () => ports.evenings.list() };
}

export function getExpressEvening(ports: { evenings: ExpressEveningRepository }) {
  return {
    async execute(id: string): Promise<ExpressEvening> {
      const evening = await ports.evenings.get(id);
      if (!evening) throw new UseCaseError("EXPRESS_NOT_FOUND");
      return evening;
    },
  };
}

/** The admin starts an evening from an existing competition; its settings are the defaults. */
export function createExpressEvening(ports: { evenings: ExpressEveningRepository }) {
  return {
    async execute(competitionSlug: string): Promise<{ id: string }> {
      const outcome = await ports.evenings.create(competitionSlug);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown_competition") throw new UseCaseError("COMPETITION_NOT_FOUND");
      return outcome;
    },
  };
}

/** The admin saves the draft: settings, events and prices, all at once. */
export function saveExpressEvening(ports: { evenings: ExpressEveningRepository }) {
  return {
    async execute(id: string, input: ExpressEveningInput): Promise<void> {
      if (!isValidInput(input)) throw new UseCaseError("EXPRESS_INVALID");
      const outcome = await ports.evenings.save(id, input);
      if (outcome !== "saved") throw new UseCaseError(REFUSALS[outcome]);
    },
  };
}

/**
 * The admin publishes the evening: refused while it is incomplete or leaves no real choice
 * (expressProblem, checked again by the database). Its lock is the start of its first event, and
 * nothing changes any more.
 */
export function publishExpressEvening(ports: { evenings: ExpressEveningRepository }) {
  return {
    async execute(id: string, now: Date): Promise<{ lockAt: string }> {
      const evening = await getExpressEvening(ports).execute(id);
      if (evening.publishedAt) throw new UseCaseError("EXPRESS_PUBLISHED");
      const problem = expressProblem(expressDraft(evening), now);
      if (problem) throw new UseCaseError(PROBLEMS[problem]);
      const outcome = await ports.evenings.publish(id);
      if (typeof outcome === "string") throw new UseCaseError(REFUSALS[outcome]);
      return outcome;
    },
  };
}
