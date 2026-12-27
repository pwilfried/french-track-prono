import { describe, expect, it } from "vitest";

import type { ExpressTeamRepository } from "@/application/manager-express-team";

/**
 * A published evening of 30 credits and three events, before its lock; each event prices five
 * athletes at 15, 12, 10, 7 and 4 credits, in that order, and the third of the first event withdrew.
 * Two players, who share no league, and a visitor. `lock` starts the evening; `enterPlaces` enters
 * (or corrects) the places of an event: [athlete number, place]; `shareLeague` puts the two players
 * in one predictions league; `cancel` calls an event off, as the admin does.
 */
type ExpressTeamWorld = {
  player: ExpressTeamRepository;
  other: ExpressTeamRepository;
  visitor: ExpressTeamRepository;
  playerId: string;
  eveningId: string;
  events: { eventId: string; athleteIds: string[] }[];
  lock: () => Promise<void>;
  enterPlaces: (event: number, places: [number, number][]) => Promise<void>;
  shareLeague: () => Promise<void>;
  cancel: (event: number) => Promise<void>;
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

    it("says which event of the evening is cancelled, before the lock and after", async () => {
      const w = await world();
      const cancelled = async () =>
        (await w.visitor.evening(w.eveningId))?.events.map((e) => e.cancelled);
      try {
        expect(await cancelled()).toEqual([false, false, false]);
        await w.cancel(1);
        expect(await cancelled()).toEqual([false, true, false]);
        await w.lock();
        expect(await cancelled()).toEqual([false, true, false]);
      } finally {
        await w.restore();
      }
    });

    it("ranks the teams once the evening is locked, from the results entered", async () => {
      const w = await world();
      const pick = (event: number, n: number) => ({
        eventId: w.events[event]!.eventId,
        athleteId: w.events[event]!.athleteIds[n - 1]!,
      });
      const lines = async (repository: ExpressTeamRepository, leagues = false) =>
        (await repository.ranking(w.eveningId, leagues))
          ?.map((l) => [l.points, l.spent])
          .sort((a, b) => b[0]! - a[0]! || a[1]! - b[1]!);
      try {
        expect(await w.player.save(w.eveningId, [pick(0, 1), pick(1, 3), pick(2, 5)])).toEqual({
          spent: 29,
        });
        expect(await w.other.save(w.eveningId, [pick(0, 2), pick(1, 2), pick(2, 5)])).toEqual({
          spent: 28,
        });
        expect(await w.visitor.ranking(w.eveningId, false)).toBeNull();
        // Before the lock, no line: the credits of another player are not readable.
        expect(await w.player.ranking(w.eveningId, false)).toEqual([]);

        await w.lock();
        await w.enterPlaces(0, [
          [1, 1],
          [2, 2],
        ]);
        await w.enterPlaces(1, [
          [2, 1],
          [3, 2],
        ]);
        await w.enterPlaces(2, [[5, 3]]);
        const seen = await w.player.evening(w.eveningId);
        expect(seen?.events[0]?.athletes[0]?.result).toEqual({ status: "ok", place: 1 });
        expect(seen?.events[2]?.athletes[0]?.result).toBeNull();
        // 10 + 7 + 5 for 29 credits; 7 + 10 + 5 for 28.
        expect(await lines(w.player)).toEqual([
          [22, 28],
          [22, 29],
        ]);
        expect(await lines(w.player, true)).toEqual([[22, 29]]);
        expect(await w.player.hasLeague()).toBe(false);

        // A corrected result: the second of the 1500 m wins it.
        await w.enterPlaces(1, [
          [3, 1],
          [2, 2],
        ]);
        expect(await lines(w.other)).toEqual([
          [25, 29],
          [19, 28],
        ]);
      } finally {
        await w.restore();
      }
    });

    it("lets a player read another's team only once locked and with a league in common", async () => {
      const w = await world();
      const team = [0, 1, 2].map((event) => ({
        eventId: w.events[event]!.eventId,
        athleteId: w.events[event]!.athleteIds[4]!,
      }));
      try {
        expect(await w.player.save(w.eveningId, team)).toEqual({ spent: 12 });
        await w.shareLeague();
        // Before the lock, not even a league mate reads it.
        expect(await w.other.teamOf(w.eveningId, w.playerId)).toBeNull();
        expect(await w.player.teamOf(w.eveningId, w.playerId)).toMatchObject({ spent: 12 });
        await w.lock();
        const seen = await w.other.teamOf(w.eveningId, w.playerId);
        expect(seen?.spent).toBe(12);
        expect(seen?.picks).toEqual(expect.arrayContaining(team));
        expect(await w.visitor.teamOf(w.eveningId, w.playerId)).toBeNull();
        expect(await w.other.teamOf(w.eveningId, crypto.randomUUID())).toBeNull();
      } finally {
        await w.restore();
      }
    });

    it("hides the team of a player who shares no league, even once locked", async () => {
      const w = await world();
      const team = [0, 1, 2].map((event) => ({
        eventId: w.events[event]!.eventId,
        athleteId: w.events[event]!.athleteIds[4]!,
      }));
      try {
        expect(await w.player.save(w.eveningId, team)).toEqual({ spent: 12 });
        await w.lock();
        expect(await w.other.teamOf(w.eveningId, w.playerId)).toBeNull();
      } finally {
        await w.restore();
      }
    });

    it("offers an evening to the home while it is open, with its own credits and events", async () => {
      const w = await world();
      try {
        const open = await w.visitor.openEvening();
        // Other published evenings may exist on a shared base: only ours is checked.
        if (open?.id === w.eveningId) expect(open).toMatchObject({ budget: 30, events: 3 });
        await w.lock();
        expect((await w.visitor.openEvening())?.id).not.toBe(w.eveningId);
      } finally {
        await w.restore();
      }
    });
  });
}
