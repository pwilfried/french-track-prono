import { UseCaseError } from "@/application/errors";
import type { AdminPentathlon, PentathlonAdminRepository } from "@/application/pentathlon-admin";
import { parisToUtc } from "@/domain/competition";

/**
 * Test double of the PentathlonAdminRepository port, with the rules of the database: admin only;
 * an unknown competition is refused; a published pentathlon no longer changes; publishing needs
 * a saved draft, an event to lock on, the opening (midnight, Paris time) before the lock and the
 * lock still ahead.
 */
export function createInMemoryPentathlonAdminStore(fixture: {
  admins: string[];
  /** Each competition, with the start of its first event (null without any event). */
  competitions: Record<string, string | null>;
  now?: () => Date;
}) {
  const pentathlons = new Map<string, AdminPentathlon>();
  const now = fixture.now ?? (() => new Date());
  return {
    /** The timetable changes: the lock follows the first event. */
    moveFirstEvent(slug: string, startsAt: string | null) {
      fixture.competitions[slug] = startsAt;
    },
    session(userId: string): PentathlonAdminRepository {
      const known = (slug: string) => {
        if (!fixture.admins.includes(userId)) throw new UseCaseError("NOT_ADMIN");
        if (!Object.hasOwn(fixture.competitions, slug)) {
          throw new UseCaseError("COMPETITION_NOT_FOUND");
        }
      };
      return {
        async find(slug) {
          known(slug);
          const saved = pentathlons.get(slug);
          return saved ? { ...structuredClone(saved), lockAt: fixture.competitions[slug]! } : null;
        },
        async save(slug, draft) {
          known(slug);
          if (pentathlons.get(slug)?.publishedAt) throw new UseCaseError("PENTATHLON_PUBLISHED");
          pentathlons.set(slug, { ...structuredClone(draft), publishedAt: null, lockAt: null });
        },
        async publish(slug) {
          known(slug);
          const saved = pentathlons.get(slug);
          if (!saved) throw new UseCaseError("PENTATHLON_NOT_FOUND");
          if (saved.publishedAt) throw new UseCaseError("PENTATHLON_PUBLISHED");
          const lock = fixture.competitions[slug];
          const opens = new Date(parisToUtc(`${saved.opensOn}T00:00`));
          if (!lock || new Date(lock) <= now() || opens >= new Date(lock)) {
            throw new UseCaseError("PENTATHLON_OPENING_INVALID");
          }
          saved.publishedAt = now().toISOString();
        },
      };
    },
  };
}
