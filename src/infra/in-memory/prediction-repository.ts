import { eventPhase } from "@/domain/countdown";
import { isInRange, type MarkRange } from "@/domain/mark-range";
import { keptMark, OTHER_ATHLETE } from "@/domain/podium-draft";
import type { PodiumGap } from "@/domain/podium-gap";
import type { Prediction, PredictionRepository } from "@/application/save-prediction";

/** What the fake needs to know about an event to apply the same rules as the database. */
export type PredictionEventFixture = {
  id: string;
  competitionSlug: string;
  lockAt: string;
  athleteIds: string[];
  /** False for a heat, or a final whose earlier rounds are not finished. Default: true. */
  predictable?: boolean;
  /** The athletes who left the final once picked (#3050). */
  left?: Omit<PodiumGap, "eventId">[];
  /** With odds: the proposed athletes; the player may also put « autre athlète » on one place. */
  proposed?: string[];
  /** The plausible marks of its discipline: a predicted mark is one of them (#702). */
  markRange?: MarkRange;
};

/**
 * Test double of the PredictionRepository port, with the rules of the database: locked after
 * `lockAt`, only athletes of the start list, only from a league of the
 * competition. All the events given belong to one competition.
 */
export function createInMemoryPredictionRepository(options: {
  events: PredictionEventFixture[];
  now?: () => Date;
}): PredictionRepository {
  const now = options.now ?? (() => new Date());
  const stored = new Map<string, Prediction>();
  const key = (userId: string, eventId: string) => `${userId}:${eventId}`;

  return {
    async find(userId, eventId) {
      return stored.get(key(userId, eventId)) ?? null;
    },
    async listForCompetition(userId, competitionSlug) {
      const ids = new Set(
        options.events.filter((e) => e.competitionSlug === competitionSlug).map((e) => e.id),
      );
      return [...stored.values()].filter((p) => p.userId === userId && ids.has(p.eventId));
    },
    async listGaps(userId) {
      return options.events.flatMap((e) => {
        const podium = stored.get(key(userId, e.id))?.podium;
        if (!podium || eventPhase(now(), e.lockAt) === "locked") return [];
        const picks = Object.values(podium);
        return (e.left ?? [])
          .filter((a) => picks.includes(a.athleteId))
          .map((a) => ({ eventId: e.id, ...a }));
      });
    },
    async save(prediction) {
      const event = options.events.find((e) => e.id === prediction.eventId);
      if (!event) throw new Error(`unknown event ${prediction.eventId}`);
      if (eventPhase(now(), event.lockAt) === "locked") return "locked";
      if (event.predictable === false) return "round_not_ready";

      const picks = [prediction.podium.first, prediction.podium.second, prediction.podium.third];
      const athletes = picks.filter((id) => id !== OTHER_ATHLETE);
      if (!athletes.every((id) => event.athleteIds.includes(id))) return "athlete_not_in_event";
      const proposed = event.proposed;
      if (proposed ? !athletes.every((id) => proposed.includes(id)) : athletes.length < 3) {
        return "athlete_not_proposed";
      }
      const range = event.markRange;
      const saved = stored.get(key(prediction.userId, prediction.eventId)) ?? null;
      const refused = picks.some((id) => {
        const mark = keptMark(prediction, id);
        return range && mark !== null && !isInRange(mark, range) && mark !== keptMark(saved, id);
      });
      if (refused) return "mark_out_of_range";
      stored.set(key(prediction.userId, prediction.eventId), prediction);
      return "saved";
    },
  };
}
