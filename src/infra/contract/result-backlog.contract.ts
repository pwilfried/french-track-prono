import { describe, expect, it } from "vitest";

import type { ResultBacklogReader } from "@/application/result-backlog";

export type ResultBacklogWorld = {
  reader: ResultBacklogReader;
  /** Two competitions of their own. */
  competitions: { slug: string; name: string }[];
  /** Adds an event to a competition (index), locked `hoursAgo` hours ago (negative: still open); returns its id. */
  addEvent(competition: number, hoursAgo: number): Promise<string>;
  enterResult(eventId: string): Promise<void>;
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
  });
}
