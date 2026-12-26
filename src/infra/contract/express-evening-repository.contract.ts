import { describe, expect, it } from "vitest";

import type { ExpressEveningRepository } from "@/application/manager-express-admin";

/**
 * An admin session, a player session, and a competition with a sprint, a distance race and a
 * field event in the future, in that order, each with six entrants; an athlete entered in none.
 * The sprint has odds (1.5 for its first athlete, 8 for another) and that athlete a PB of 10.90,
 * 11.00 indoors.
 */
type ExpressEveningWorld = {
  admin: ExpressEveningRepository;
  player: ExpressEveningRepository;
  competitionSlug: string;
  events: { eventId: string; startsAt: string; athleteIds: string[] }[];
  outsiderId: string;
  restore: () => Promise<void>;
};

const priced = (athleteIds: string[], prices: number[]) =>
  athleteIds.slice(0, prices.length).map((athleteId, i) => ({ athleteId, price: prices[i]! }));

/** Contract of the ExpressEveningRepository port, run against the in-memory fake AND Supabase. */
export function expressEveningRepositoryContract(
  name: string,
  world: () => Promise<ExpressEveningWorld>,
) {
  describe(`ExpressEveningRepository contract: ${name}`, () => {
    it("lets an admin prepare and publish an evening, then freezes it", async () => {
      const w = await world();
      try {
        expect(await w.player.create(w.competitionSlug)).toBe("not_admin");
        const created = await w.admin.create(w.competitionSlug);
        if (typeof created === "string") throw new Error(created);

        const draft = await w.admin.get(created.id);
        expect(draft).toMatchObject({ budget: 30, eventCount: 3, publishedAt: null, events: [] });
        expect(draft?.candidates.map((c) => c.eventId)).toEqual(w.events.map((e) => e.eventId));
        expect(await w.player.get(created.id)).toBeNull();
        // What prices an athlete (#2513).
        const sprint = draft!.candidates[0]!;
        expect(sprint).toMatchObject({ unit: "time", lowerIsBetter: true, otherOdds: 8 });
        expect(draft!.candidates[2]).toMatchObject({ unit: "distance", otherOdds: null });
        expect(
          sprint.entrants.find((a) => a.athleteId === w.events[0]!.athleteIds[0]),
        ).toMatchObject({
          odds: 1.5,
          outdoor: { sb: null, pb: "10.90" },
          indoor: { sb: null, pb: "11.00" },
        });

        const events = w.events.map((e) => ({
          eventId: e.eventId,
          prices: priced(e.athleteIds, [15, 12, 10, 7, 4]),
        }));
        expect(
          await w.admin.save(created.id, {
            budget: 30,
            eventCount: 3,
            events: [
              { eventId: w.events[0]!.eventId, prices: [{ athleteId: w.outsiderId, price: 5 }] },
            ],
          }),
        ).toBe("athletes");
        expect(
          await w.admin.save(created.id, {
            budget: 30,
            eventCount: 3,
            events: events.map((e) => ({
              ...e,
              prices: e.prices.map((p) => ({ ...p, price: 1 })),
            })),
          }),
        ).toBe("saved");
        expect(await w.admin.publish(created.id)).toBe("choice");

        expect(await w.player.save(created.id, { budget: 30, eventCount: 3, events })).toBe(
          "not_admin",
        );
        expect(await w.admin.save(created.id, { budget: 30, eventCount: 3, events })).toBe("saved");
        expect((await w.admin.get(created.id))?.events).toEqual(events);
        expect(await w.player.publish(created.id)).toBe("not_admin");
        expect(await w.admin.publish(created.id)).toEqual({ lockAt: w.events[0]!.startsAt });

        expect(await w.admin.save(created.id, { budget: 40, eventCount: 3, events })).toBe(
          "published",
        );
        expect(await w.admin.publish(created.id)).toBe("published");
        const published = await w.player.get(created.id);
        expect(published).toMatchObject({ budget: 30, lockAt: w.events[0]!.startsAt });
        expect((await w.player.list()).map((e) => e.id)).toContain(created.id);
      } finally {
        await w.restore();
      }
    });
  });
}
