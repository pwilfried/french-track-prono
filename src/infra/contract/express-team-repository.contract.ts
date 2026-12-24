import { describe, expect, it } from "vitest";

import type { ExpressTeamRepository } from "@/application/manager-express-team";

/**
 * A published evening of 30 credits and three events, before its lock; each event prices five
 * athletes at 15, 12, 10, 7 and 4 credits, in that order, and the third of the first event withdrew.
 * Two players and a visitor.
 */
export type ExpressTeamWorld = {
  player: ExpressTeamRepository;
  other: ExpressTeamRepository;
  visitor: ExpressTeamRepository;
  eveningId: string;
  events: { eventId: string; athleteIds: string[] }[];
  restore: () => Promise<void>;
};

/** Contract of the ExpressTeamRepository port, run against the in-memory fake AND Supabase. */
export function expressTeamRepositoryContract(
  name: string,
  world: () => Promise<ExpressTeamWorld>,
) {
  describe(`ExpressTeamRepository contract: ${name}`, () => {
    it("shows the evening to all, saves one team per player and refuses what breaks the rules", async () => {
      const w = await world();
      const pick = (event: number, n: number) => ({
        eventId: w.events[event]!.eventId,
        athleteId: w.events[event]!.athleteIds[n - 1]!,
      });
      try {
        const seen = await w.visitor.evening(w.eveningId);
        expect(seen).toMatchObject({ id: w.eveningId, budget: 30 });
        expect(seen?.events.map((e) => e.eventId)).toEqual(w.events.map((e) => e.eventId));
        expect(seen?.events[0]?.athletes.map((a) => [a.price, a.withdrawn])).toEqual([
          [15, false],
          [12, false],
          [10, true],
          [7, false],
          [4, false],
        ]);
        expect(await w.visitor.evening(crypto.randomUUID())).toBeNull();
        expect(await w.visitor.myTeam(w.eveningId)).toBeNull();
        const team = [pick(0, 1), pick(1, 3), pick(2, 5)];
        expect(await w.visitor.save(w.eveningId, team)).toBe("sign_in");

        expect(await w.player.myTeam(w.eveningId)).toBeNull();
        expect(await w.player.save(w.eveningId, [pick(0, 1), pick(1, 1), pick(2, 3)])).toBe(
          "budget",
        );
        expect(await w.player.save(w.eveningId, [pick(0, 3), pick(1, 3), pick(2, 5)])).toBe(
          "withdrawn",
        );
        expect(await w.player.save(w.eveningId, [pick(0, 1), pick(1, 3)])).toBe("events");
        expect(await w.player.save(w.eveningId, team)).toEqual({ spent: 29 });
        const changed = [pick(0, 2), pick(1, 2), pick(2, 5)];
        expect(await w.player.save(w.eveningId, changed)).toEqual({ spent: 28 });
        const mine = await w.player.myTeam(w.eveningId);
        expect(mine?.spent).toBe(28);
        expect(mine?.picks).toEqual(expect.arrayContaining(changed));
        expect(mine?.picks).toHaveLength(3);

        // The same athletes are open to every player; a team is not seen before the lock.
        expect(await w.other.myTeam(w.eveningId)).toBeNull();
        expect(await w.other.save(w.eveningId, changed)).toEqual({ spent: 28 });
      } finally {
        await w.restore();
      }
    });
  });
}
