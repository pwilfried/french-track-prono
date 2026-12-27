import type { CancellationEffects, EventCancellationRepository } from "@/application/cancel-event";
import type { Cancellation } from "@/domain/event-cancellation";

export type FakeCancellableEvent = {
  id: string;
  slug: string;
  final: boolean;
  hasResult: boolean;
  effects: CancellationEffects;
  cancellation: Cancellation | null;
};

/** Test double of the EventCancellationRepository port (#2302), with the rules of the database. */
export function createInMemoryEventCancellationRepository(
  events: FakeCancellableEvent[],
  isAdmin = true,
): EventCancellationRepository {
  const bySlug = (slug: string) => events.find((e) => e.slug === slug);
  return {
    async effects(eventId) {
      if (!isAdmin) return "not_admin";
      return events.find((e) => e.id === eventId)?.effects ?? "unknown";
    },
    async cancel(slug, cancellation) {
      if (!isAdmin) return "not_admin";
      const event = bySlug(slug);
      if (!event) return "unknown";
      if (event.cancellation) return "already";
      if (!event.final) return "invalid";
      if (event.hasResult) return "has_result";
      event.cancellation = cancellation;
      return "cancelled";
    },
    async restore(slug) {
      if (!isAdmin) return "not_admin";
      const event = bySlug(slug);
      if (!event) return "unknown";
      event.cancellation = null;
      return "restored";
    },
  };
}
