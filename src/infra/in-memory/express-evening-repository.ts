import {
  type ExpressCandidateEvent,
  type ExpressEvening,
  type ExpressEveningRepository,
  expressDraft,
} from "@/application/manager-express-admin";
import { EXPRESS_BOUNDS, expressLock, expressProblem } from "@/domain/manager-express";

type Competition = {
  slug: string;
  name: string;
  startsOn: string;
  venue?: ExpressEvening["venue"];
  events: ExpressCandidateEvent[];
};
type Stored = Omit<ExpressEvening, "candidates" | "competitionName" | "venue"> & {
  competitionSlug: string;
};

/**
 * Test double of the ExpressEveningRepository port: one store, a session per player. Same checks
 * as the database (admin_save_express_evening, admin_publish_express_evening).
 */
export function createInMemoryExpressEveningStore(
  competitions: Competition[],
  options: { now?: () => Date; defaults?: { budget: number; eventCount: number } } = {},
) {
  const now = options.now ?? (() => new Date());
  const defaults = options.defaults ?? { budget: 30, eventCount: 3 };
  const evenings = new Map<string, Stored>();
  const competitionOf = (evening: Stored) =>
    competitions.find((c) => c.slug === evening.competitionSlug)!;
  const full = (evening: Stored): ExpressEvening => {
    const competition = competitionOf(evening);
    const { id, budget, eventCount, publishedAt, lockAt, events } = structuredClone(evening);
    return {
      id,
      budget,
      eventCount,
      publishedAt,
      lockAt,
      events,
      competitionName: competition.name,
      venue: competition.venue ?? "outdoor",
      candidates: structuredClone(competition.events),
    };
  };

  return {
    session({ isAdmin }: { isAdmin: boolean }): ExpressEveningRepository {
      return {
        async list() {
          return [...evenings.values()]
            .filter((e) => isAdmin || e.publishedAt)
            .map((e) => ({
              id: e.id,
              competitionName: competitionOf(e).name,
              startsOn: competitionOf(e).startsOn,
              publishedAt: e.publishedAt,
              lockAt: e.lockAt,
            }));
        },
        async get(id) {
          const evening = evenings.get(id);
          return evening && (isAdmin || evening.publishedAt) ? full(evening) : null;
        },
        async create(competitionSlug) {
          if (!isAdmin) return "not_admin";
          if (!competitions.some((c) => c.slug === competitionSlug)) return "unknown_competition";
          const id = crypto.randomUUID();
          evenings.set(id, {
            id,
            competitionSlug,
            ...defaults,
            publishedAt: null,
            lockAt: null,
            events: [],
          });
          return { id };
        },
        async save(id, input) {
          if (!isAdmin) return "not_admin";
          const evening = evenings.get(id);
          if (!evening) return "not_found";
          if (evening.publishedAt) return "published";
          const { budget, events } = EXPRESS_BOUNDS;
          if (
            input.budget < budget.min ||
            input.budget > budget.max ||
            input.eventCount < events.min ||
            input.eventCount > events.max
          )
            return "invalid";
          if (input.events.length > input.eventCount) return "events";
          const candidates = competitionOf(evening).events;
          for (const event of input.events) {
            const candidate = candidates.find((c) => c.eventId === event.eventId);
            if (!candidate) return "events";
            if (event.prices.length > EXPRESS_BOUNDS.athletesPerEvent.max) return "athletes";
            if (
              !event.prices.every((p) =>
                candidate.entrants.some((a) => a.athleteId === p.athleteId),
              )
            )
              return "athletes";
          }
          evenings.set(id, { ...evening, ...structuredClone(input) });
          return "saved";
        },
        async publish(id) {
          if (!isAdmin) return "not_admin";
          const evening = evenings.get(id);
          if (!evening) return "not_found";
          if (evening.publishedAt) return "published";
          const draft = expressDraft(full(evening));
          const problem = expressProblem(draft, now());
          if (problem) return problem === "families" ? "events" : problem;
          const lockAt = expressLock(draft.events)!;
          evenings.set(id, { ...evening, lockAt, publishedAt: now().toISOString() });
          return { lockAt };
        },
      };
    },
  };
}
