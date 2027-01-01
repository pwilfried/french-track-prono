import { describe, expect, it } from "vitest";

import type { MyPredictionsReader } from "@/application/my-predictions";

/** An event of the world: its id and the four athletes of its start list. */
export type WorldEvent = { eventId: string; athleteIds: string[] };

export type MyPredictionsWorld = {
  competitionSlug: string;
  myId: string;
  /** The reader of my session. */
  mine: MyPredictionsReader;
  /** The reader of another player's session, who predicted every event of the world too. */
  theirs: MyPredictionsReader;
  /** An open final I have not predicted. */
  toDo: WorldEvent;
  /**
   * An open final where my podium is the first three athletes, with a « Double » played on it in a
   * league of mine.
   */
  placed: WorldEvent;
  /**
   * A locked final where my podium is the first three athletes, its result 2nd, 1st, 4th (the
   * fourth athlete 3rd), and my points computed: 7, two athletes on the podium.
   */
  scored: WorldEvent;
  /** Cancels a final of the world (#2302). */
  cancel(eventId: string): Promise<void>;
  /** Takes an athlete off the start list of a final players predicted (#3049). */
  withdraw(eventId: string, athleteId: string): void;
  /** Adds a heat, not run yet, to the race of a final; `run` gives it its result. */
  addHeat(eventId: string): Promise<{ run(): Promise<void> }>;
  /** Empties the start list of a final. */
  emptyStartList(eventId: string): Promise<void>;
  /** The name of my one league, which plays `competitionSlug`; the other player is not in it. */
  myLeagueName: string;
};

/**
 * Contract of the MyPredictionsReader port (#1347), run against the in-memory fake AND the real
 * Supabase adapter: a player reads their own predictions only, never another's before the lock.
 */
export function myPredictionsReaderContract(
  name: string,
  world: () => Promise<MyPredictionsWorld>,
) {
  describe(`MyPredictionsReader contract: ${name}`, () => {
    it("lists an open final without my podium to do, and not the ones I predicted", async () => {
      const w = await world();

      const ids = (await w.mine.toDo(w.myId)).map((f) => f.eventId);

      expect(ids).toContain(w.toDo.eventId);
      expect(ids).not.toContain(w.placed.eventId);
      expect(ids).not.toContain(w.scored.eventId);
    });

    it("marks a final waiting for a round, even without a start list, until its result (#3145)", async () => {
      const w = await world();
      const find = async () =>
        (await w.mine.toDo(w.myId)).find((f) => f.eventId === w.toDo.eventId);
      expect((await find())?.awaitsRounds).toBe(false);

      const heat = await w.addHeat(w.toDo.eventId);
      expect((await find())?.awaitsRounds).toBe(true);
      await heat.run();
      expect((await find())?.awaitsRounds).toBe(false);

      await w.emptyStartList(w.toDo.eventId);
      expect(await find()).toBeUndefined();
      await w.addHeat(w.toDo.eventId);
      expect((await find())?.awaitsRounds).toBe(true);
    });

    it("tells the family of each final, for its animal", async () => {
      const w = await world();

      const final = (await w.mine.toDo(w.myId)).find((f) => f.eventId === w.toDo.eventId);

      expect(final?.family).toBe("sprint");
    });

    it("lists my podium not scored yet, with the names of its start list and my joker", async () => {
      const w = await world();

      const placed = await w.mine.placed(w.myId);

      expect(placed.map((p) => p.final.eventId)).toEqual([w.placed.eventId]);
      const [a, b, c] = w.placed.athleteIds;
      expect(placed[0]!.final.competitionSlug).toBe(w.competitionSlug);
      expect(placed[0]!.podium).toEqual({ first: a, second: b, third: c });
      expect(placed[0]!.athletes.map((x) => x.athleteId).sort()).toEqual(
        [...w.placed.athleteIds].sort(),
      );
      expect(placed[0]!.athletes.every((x) => x.name.length > 0 && x.rank === null)).toBe(true);
      expect(placed[0]!.jokers).toEqual(["double"]);
    });

    it("moves an open podium an athlete left back to what is to do, naming them (#3050)", async () => {
      const w = await world();
      const [a] = w.placed.athleteIds as [string];
      w.withdraw(w.placed.eventId, a);

      expect(await w.mine.placed(w.myId)).toEqual([]);
      const final = (await w.mine.toDo(w.myId)).find((f) => f.eventId === w.placed.eventId);
      expect(final?.gaps).toEqual([
        {
          eventId: w.placed.eventId,
          athleteId: a,
          name: expect.stringMatching(/./),
          reason: "withdrawn",
        },
      ]);
    });

    it("still names an athlete of my locked podium who left the start list (#3049)", async () => {
      const w = await world();
      const c = w.scored.athleteIds[2]!;
      w.withdraw(w.scored.eventId, c);

      const [scored] = await w.mine.scored(w.myId, {
        competitionSlug: w.competitionSlug,
        offset: 0,
        limit: 10,
      });

      expect(scored!.podium.third).toBe(c);
      const names = scored!.athletes.filter((x) => x.athleteId === c).map((x) => x.name);
      expect(names).toHaveLength(1);
      expect(names[0]).not.toBe("");
    });

    it("lists my scored podium with its points, its reasons and the official ranks", async () => {
      const w = await world();

      const scored = await w.mine.scored(w.myId, {
        competitionSlug: w.competitionSlug,
        offset: 0,
        limit: 10,
      });

      expect(scored.map((s) => s.final.eventId)).toEqual([w.scored.eventId]);
      const [a, b, c, d] = w.scored.athleteIds as [string, string, string, string];
      const line = scored[0]!;
      expect(line.points).toBe(7);
      expect(line.reasons).toEqual([
        { kind: "on_podium", slot: 1 },
        { kind: "on_podium", slot: 2 },
      ]);
      expect(line.podium).toEqual({ first: a, second: b, third: c });
      const rankOf = new Map(line.athletes.map((x) => [x.athleteId, x.rank]));
      expect([a, b, c, d].map((id) => rankOf.get(id))).toEqual([2, 1, null, 3]);
    });

    it("reads one page of the scored podiums, of the competition asked", async () => {
      const w = await world();

      expect(
        await w.mine.scored(w.myId, { competitionSlug: w.competitionSlug, offset: 1, limit: 10 }),
      ).toEqual([]);
      const everywhere = await w.mine.scored(w.myId, {
        competitionSlug: null,
        offset: 0,
        limit: 10,
      });
      expect(everywhere.map((s) => s.final.eventId)).toEqual([w.scored.eventId]);
      expect(
        await w.mine.scored(w.myId, {
          competitionSlug: "no-such-competition",
          offset: 0,
          limit: 10,
        }),
      ).toEqual([]);
    });

    it("moves a cancelled final from the ones to do or placed to the scored ones, without points", async () => {
      const w = await world();
      await w.cancel(w.toDo.eventId);
      await w.cancel(w.placed.eventId);

      expect((await w.mine.toDo(w.myId)).map((f) => f.eventId)).not.toContain(w.toDo.eventId);
      expect(await w.mine.placed(w.myId)).toEqual([]);
      const scored = await w.mine.scored(w.myId, {
        competitionSlug: w.competitionSlug,
        offset: 0,
        limit: 10,
      });
      expect(scored.map((s) => s.final.eventId).sort()).toEqual(
        [w.placed.eventId, w.scored.eventId].sort(),
      );
      const line = scored.find((s) => s.final.eventId === w.placed.eventId)!;
      expect(line).toMatchObject({ points: 0, reasons: [], jokers: ["double"] });
      expect(line.final.cancellation).toEqual({ reason: "weather", note: null });
    });

    it("never shows my open podium to another player", async () => {
      const w = await world();

      expect(await w.theirs.placed(w.myId)).toEqual([]);
    });

    it("reads my league with its name and the competitions it plays", async () => {
      const w = await world();

      expect(await w.mine.myLeagues(w.myId)).toEqual([
        { name: w.myLeagueName, competitionSlugs: [w.competitionSlug] },
      ]);
    });

    // Break-check of v0.54 (#1849): « Pour tes ligues : <noms> » (#1842) never names a league of
    // another player, even when an attacker asks with that player's id.
    it("never shows the name of my league to another player who asks with my id", async () => {
      const w = await world();

      expect(await w.theirs.myLeagues(w.myId)).toEqual([]);
    });
  });
}
