import { describe, expect, it } from "vitest";

import type {
  StartListImportRepository,
  StartListNewAthlete,
} from "@/application/import-start-list";
import type { StartListEntry, StartListRepository } from "@/application/set-start-list";
import type { EventGender } from "@/domain/event";
import { athleteSlug } from "@/domain/start-list-import";

/**
 * An event of its own with at least four athletes on its start list (`candidateId` may be a fifth),
 * an athlete on none, an athlete of a gender, and ways to make an athlete of the list "in use" (in
 * the result) or predicted.
 */
export type StartListWorld = {
  eventId: string;
  athleteIds: string[];
  outsiderId: string;
  gender: EventGender;
  /** The discipline of the event; the athletes of its start list run it. */
  discipline: string;
  /** An athlete of the gender who runs the discipline. */
  candidateId: string;
  /** An athlete of the gender who does not run the discipline. */
  nonRunnerId: string;
  /** Enters these athletes in the competition of the event (its « engagés »). */
  enter: (athleteIds: string[]) => void;
  markInUse: (athleteId: string) => void;
  /** A player names these three athletes on their podium. */
  predict: (athleteIds: [string, string, string]) => Promise<void> | void;
  /** Makes the event a round leading to a new event, ranks its first three athletes 1 to 3. */
  makeRound: () => Promise<string>;
  admin: StartListRepository & StartListImportRepository;
  player: StartListRepository & StartListImportRepository;
};

/** A new athlete with a name of its own, so a run never meets a twin of an earlier one. */
const newAthlete = (index: number, name: string): StartListNewAthlete => {
  const unique = `${name} ${crypto
    .randomUUID()
    .replace(/[^a-f]/g, "")
    .slice(0, 8)}`;
  return { index, name: unique, countryCode: "FRA", slug: athleteSlug(unique) };
};

const byId = (a: StartListEntry, b: StartListEntry) => a.athleteId.localeCompare(b.athleteId);

/** Contract of the StartListRepository port, run against the in-memory fake AND Supabase. */
export function startListRepositoryContract(name: string, world: () => Promise<StartListWorld>) {
  describe(`StartListRepository contract: ${name}`, () => {
    it("lists the athletes of a gender as candidates, with how they fit the discipline", async () => {
      const w = await world();

      const candidates = await w.admin.candidates(w.gender, w.discipline, w.eventId);

      expect(candidates.map((c) => c.athleteId)).toContain(w.candidateId);
      expect(new Set(candidates.map((c) => c.athleteId)).size).toBe(candidates.length);
      const runner = candidates.find((c) => c.athleteId === w.candidateId);
      expect(runner?.fit === "primary" || runner?.fit === "discipline").toBe(true);
      expect(
        (await w.admin.candidates(w.gender, "Discipline inconnue", w.eventId)).every(
          (c) => c.fit === "other",
        ),
      ).toBe(true);
    });

    it("flags the entered athletes and still lists the others (#1812)", async () => {
      const w = await world();
      w.enter([w.nonRunnerId]);

      const candidates = await w.admin.candidates(w.gender, w.discipline, w.eventId);

      const byId = new Map(candidates.map((c) => [c.athleteId, c]));
      expect(byId.get(w.nonRunnerId)?.entered).toBe(true);
      expect(byId.get(w.nonRunnerId)?.fit).toBe("other");
      // A runner who is not entered is still a candidate, so the search finds them.
      const runner = byId.get(w.candidateId);
      expect(runner).toBeDefined();
      expect(runner?.fit).not.toBe("other");
    });

    it("lets an admin replace a start list, removing, adding and updating season bests", async () => {
      const w = await world();
      const next: StartListEntry[] = [
        { athleteId: w.athleteIds[0]!, seasonBest: "10.72" },
        { athleteId: w.athleteIds[1]!, seasonBest: null },
        { athleteId: w.outsiderId, seasonBest: "11.01" },
      ];

      expect(await w.admin.replace(w.eventId, next, [])).toBe("saved");

      expect((await w.player.find(w.eventId)).sort(byId)).toEqual([...next].sort(byId));
    });

    it("refuses a player who is not admin and keeps the start list", async () => {
      const w = await world();
      const before = (await w.admin.find(w.eventId)).sort(byId);

      expect(
        await w.player.replace(w.eventId, [{ athleteId: w.outsiderId, seasonBest: null }], []),
      ).toBe("not_admin");

      expect((await w.admin.find(w.eventId)).sort(byId)).toEqual(before);
    });

    it("refuses to remove an athlete in use and keeps the start list", async () => {
      const w = await world();
      w.markInUse(w.athleteIds[0]!);
      const before = (await w.admin.find(w.eventId)).sort(byId);

      expect(
        await w.admin.replace(
          w.eventId,
          w.athleteIds.slice(1).map((athleteId) => ({ athleteId, seasonBest: null })),
          [w.athleteIds[0]!],
        ),
      ).toBe("athlete_in_use");

      expect((await w.admin.find(w.eventId)).sort(byId)).toEqual(before);
    });

    it("takes a predicted athlete off the start list only once confirmed (#3049)", async () => {
      const w = await world();
      const [a, b, c, d] = w.athleteIds as [string, string, string, string];
      await w.predict([a, b, c]);
      await w.predict([a, d, b]);
      const without = [b, c, d].map((athleteId) => ({ athleteId, seasonBest: null }));
      const before = (await w.admin.find(w.eventId)).sort(byId);

      expect(await w.player.picks(w.eventId)).toEqual([]);
      const picks = await w.admin.picks(w.eventId);
      expect(new Map(picks.map((p) => [p.athleteId, p.players]))).toEqual(
        new Map([
          [a, 2],
          [b, 2],
          [c, 1],
          [d, 1],
        ]),
      );
      expect(picks.every((p) => p.name !== "")).toBe(true);

      expect(await w.admin.replace(w.eventId, without, [])).toBe("to_confirm");
      expect(await w.admin.importList(w.eventId, without, [], [b])).toBe("to_confirm");
      expect((await w.admin.find(w.eventId)).sort(byId)).toEqual(before);

      expect(await w.admin.replace(w.eventId, without, [a])).toBe("saved");
      expect((await w.admin.find(w.eventId)).map((e) => e.athleteId)).not.toContain(a);
      // Gone from the list, they are not to confirm again.
      expect((await w.admin.picks(w.eventId)).map((p) => p.athleteId)).not.toContain(a);
      expect(await w.admin.importList(w.eventId, without.slice(1), [], [b])).toBe("saved");
    });

    it("imports a start list with a new athlete in one go (#2183)", async () => {
      const w = await world();

      expect(
        await w.admin.importList(
          w.eventId,
          [
            { athleteId: w.athleteIds[0]!, seasonBest: "10.80" },
            { newIndex: 0, seasonBest: null },
          ],
          [newAthlete(0, "Contrat Nouvelle")],
          [],
        ),
      ).toBe("saved");

      const list = await w.player.find(w.eventId);
      expect(list).toHaveLength(2);
      expect(list).toContainEqual({ athleteId: w.athleteIds[0]!, seasonBest: "10.80" });
    });

    it("keeps the spelling linked to a known athlete for the next import (#2924)", async () => {
      const w = await world();
      const athleteId = w.candidateId;
      const spelling = newAthlete(0, "Contrat Surnom").name;
      const paste = (variant: string) =>
        w.admin.importList(w.eventId, [{ athleteId, seasonBest: null, variant }], [], []);
      const spellings = async () =>
        (await w.admin.candidates(w.gender, w.discipline, w.eventId)).find(
          (c) => c.athleteId === athleteId,
        )?.variants ?? [];

      expect(await paste("<b>")).toBe("invalid");
      expect(await paste(spelling)).toBe("saved");
      expect(await spellings()).toContain(spelling);
    });

    it("refuses an import by a player, a twin in the paste or an athlete in use, and keeps the start list", async () => {
      const w = await world();
      const before = (await w.admin.find(w.eventId)).sort(byId);
      const twin = newAthlete(0, "Contrat Jumelle");
      const lines = [
        { newIndex: 0, seasonBest: null },
        { newIndex: 1, seasonBest: null },
      ];

      expect(await w.player.importList(w.eventId, lines.slice(0, 1), [twin], [])).toBe("not_admin");
      expect(await w.admin.importList(w.eventId, lines, [twin, { ...twin, index: 1 }], [])).toBe(
        "duplicate",
      );
      w.markInUse(w.athleteIds[0]!);
      expect(
        await w.admin.importList(
          w.eventId,
          lines.slice(0, 1),
          [newAthlete(0, "Contrat Perdue")],
          [],
        ),
      ).toBe("athlete_in_use");

      expect((await w.admin.find(w.eventId)).sort(byId)).toEqual(before);
    });

    it("qualifies the first of a round for the next one, and refuses a round leading nowhere", async () => {
      const w = await world();
      expect(await w.admin.promote(w.eventId, 2)).toBe("no_next_round");
      const next = await w.makeRound();

      expect(await w.player.promote(w.eventId, 2)).toBe("not_admin");
      expect(await w.admin.promote(w.eventId, 2)).toBe(2);

      expect((await w.admin.find(next)).map((e) => e.athleteId).sort()).toEqual(
        w.athleteIds.slice(0, 2).sort(),
      );
    });

    it("never qualifies again an athlete taken off the next start list, until put back by hand", async () => {
      const w = await world();
      const next = await w.makeRound();
      const [first, second] = w.athleteIds
        .slice(0, 2)
        .map((athleteId): StartListEntry => ({ athleteId, seasonBest: null }));
      await w.admin.promote(w.eventId, 2);

      expect(await w.admin.replace(next, [first!], [])).toBe("saved");
      expect(await w.admin.promote(w.eventId, 2)).toBe(0);
      expect((await w.admin.find(next)).map((e) => e.athleteId)).toEqual([first!.athleteId]);

      expect(await w.admin.replace(next, [first!, second!], [])).toBe("saved");
      expect((await w.admin.find(next)).map((e) => e.athleteId).sort()).toEqual(
        w.athleteIds.slice(0, 2).sort(),
      );
    });
  });
}
