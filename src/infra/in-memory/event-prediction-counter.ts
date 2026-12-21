import type { EventPredictionCounter } from "@/application/event-prediction-count";
import { UseCaseError } from "@/application/errors";

/**
 * Test double of the EventPredictionCounter port (#1611): the predictions of an event are counted
 * by id, and only an admin reads the count, as in the SQL function.
 */
export function createInMemoryEventPredictionCounter(
  predictions: Map<string, number>,
  who: { admin: boolean },
): EventPredictionCounter {
  return {
    async count(eventId) {
      if (!who.admin) throw new UseCaseError("NOT_ADMIN");
      return predictions.get(eventId) ?? 0;
    },
  };
}
