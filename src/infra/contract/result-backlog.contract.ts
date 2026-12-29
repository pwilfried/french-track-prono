import { describe, expect, it } from "vitest";

import type { ResultBacklogReader } from "@/application/result-backlog";

export type ResultBacklogWorld = {
  reader: ResultBacklogReader;
  /** Two competitions of their own. */
  competitions: { slug: string; name: string }[];
  /** Adds an event to a competition (index), locked `hoursAgo` hours ago (negative: still open); returns its id. */
  addEvent(competition: number, hoursAgo: number): Promise<string>;
  enterResult(eventId: string): Promise<void>;
  /** Adds a round leading to an event, locked 3 hours ago: a semi-final unless told otherwise. */
  addRound(parentId: string, round?: "semi" | "series"): Promise<{ id: string; slug: string }>;
};

/** Contract of the ResultBacklogReader port (#1208), run against the fake AND Supabase. */
export function resultBacklogContract(name: string, world: () => Promise<ResultBacklogWorld>) {
  describe(`ResultBacklogReader contract: ${name}`, () => {
    it("lists the locked events without a result of every competition, with their competition", async () => {
      const w = await world();
      const first = await w.addEvent(0, 30);
      const second = await w.addEvent(1, 2);
      const entered = await w.addEvent(1, 3);
      const open = await w.addEvent(0, -5);
      await w.enterResult(entered);

      const ours = (await w.reader.listWithoutResult(new Date())).filter((e) =>
        [first, second, entered, open].includes(e.id),
      );
      expect(ours.map((e) => [e.id, e.competitionSlug, e.competitionName]).sort()).toEqual(
        [
          [first, w.competitions[0]!.slug, w.competitions[0]!.name],
          [second, w.competitions[1]!.slug, w.competitions[1]!.name],
        ].sort(),
      );
    });

    it("reads the lock at the given time", async () => {
      const w = await world();
      const soon = await w.addEvent(0, -5);
      const later = new Date(Date.now() + 6 * 3_600_000);
      expect((await w.reader.listWithoutResult(later)).map((e) => e.id)).toContain(soon);
      expect((await w.reader.listWithoutResult(new Date())).map((e) => e.id)).not.toContain(soon);
    });

    it("lists the events locking in a window of every competition, with the rounds leading to them", async () => {
      const w = await world();
      const soon = await w.addEvent(0, -2);
      const tomorrow = await w.addEvent(1, -30);
      const tooFar = await w.addEvent(0, -60);
      const past = await w.addEvent(1, 1);
      const heat = await w.addRound(soon);
      const otherHeat = await w.addRound(soon);
      const early = await w.addRound(heat.id, "series");
      await w.enterResult(heat.id);

      const now = new Date();
      const ours = (
        await w.reader.listLockingBetween(now, new Date(now.getTime() + 48 * 3_600_000))
      ).filter((e) => [soon, tomorrow, tooFar, past].includes(e.id));
      expect(ours.map((e) => [e.id, e.competitionSlug]).sort()).toEqual(
        [
          [soon, w.competitions[0]!.slug],
          [tomorrow, w.competitions[1]!.slug],
        ].sort(),
      );
      const rounds = ours.find((e) => e.id === soon)!.previousRounds;
      expect(rounds.map((r) => [r.slug, r.status, r.direct]).sort()).toEqual(
        [
          [heat.slug, "finished", true],
          [otherHeat.slug, "upcoming", true],
          [early.slug, "upcoming", false],
        ].sort(),
      );
      expect(ours.find((e) => e.id === tomorrow)!.previousRounds).toEqual([]);
    });
  });
}
