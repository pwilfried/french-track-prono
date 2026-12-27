import { describe, expect, it } from "vitest";

import type { PentathlonRepository } from "@/application/pentathlon";

import { TEST_OUTFIT } from "./test-player";

export type PentathlonWorld = {
  ana: PentathlonRepository;
  bob: PentathlonRepository;
  cleo: PentathlonRepository;
  pseudos: { ana: string; bob: string; cleo: string };
  /**
   * An open pentathlon: a number, a choice (« Aucun », « Un seul »), an athlete, a family, a yes
   * or no. « Éléa Démo » (FRA) and « Tavi Démo » (JAM, better known) are entered in the 100 m.
   */
  openSlug: string;
  /** A published pentathlon that opens in 30 days. */
  soonSlug: string;
  /** Moves the first event of the open pentathlon to this instant (ISO). */
  moveFirstEvent: (startsAt: string) => Promise<void>;
  /** The admin validates the right answers of a question, with the points of each answer given. */
  validate: (questionId: string, right: string[], points: Record<string, number>) => Promise<void>;
  /** The athlete wins the 100 m, a final. */
  winFinal: (athlete: { athleteId: string; name: string; countryCode: string }) => Promise<void>;
  blockCleo: () => Promise<void>;
};

/** Contract of the PentathlonRepository port (#1833), run against the fake AND Supabase. */
export function pentathlonRepositoryContract(name: string, world: () => Promise<PentathlonWorld>) {
  describe(`PentathlonRepository contract: ${name}`, () => {
    it("saves each answer on its own, for its player only, until the first event starts", async () => {
      const w = await world();
      const before = await w.ana.find(w.openSlug);
      expect(before?.questions.map((q) => q.answerType)).toEqual([
        "number",
        "choice",
        "athlete",
        "family",
        "yes_no",
      ]);
      expect(before?.questions[0]).toMatchObject({
        label: "Combien de médailles ?",
        help: "Relais compris.",
        choices: null,
        points: 1000,
        pointsPerGap: 200,
        answer: null,
        athlete: null,
      });
      const ids = before!.questions.map((q) => q.id);

      await w.ana.answer(ids[0]!, "5");
      await w.ana.answer(ids[0]!, "6");
      await w.ana.answer(ids[1]!, "Un seul");
      const [tavi] = await w.ana.athletes(w.openSlug, "tavi", []);
      await w.ana.answer(ids[2]!, tavi!.athleteId);
      const mine = await w.ana.find(w.openSlug);
      expect(mine?.questions.map((q) => q.answer)).toEqual([
        "6",
        "Un seul",
        tavi!.athleteId,
        null,
        null,
      ]);
      expect(mine?.questions[2]?.athlete).toEqual({ name: "Tavi Démo", countryCode: "JAM" });
      expect((await w.bob.find(w.openSlug))?.questions.every((q) => q.answer === null)).toBe(true);

      await w.bob.answer(ids[0]!, "3");
      expect((await w.ana.find(w.openSlug))?.questions[0]?.answer).toBe("6");

      const started = new Date(Date.now() - 60_000);
      await w.moveFirstEvent(started.toISOString());
      await expect(w.ana.answer(ids[0]!, "7")).rejects.toMatchObject({
        code: "PENTATHLON_LOCKED",
      });
      const locked = await w.ana.find(w.openSlug);
      expect(Date.parse(locked!.lockAt)).toBe(started.getTime());
      expect(locked?.questions[0]?.answer).toBe("6");
    });

    it("follows each question from the lock on, then ranks the players on their points (#2341)", async () => {
      const w = await world();
      const page = { offset: 0, limit: 50 };
      const ids = (await w.ana.find(w.openSlug))!.questions.map((q) => q.id);
      const [tavi] = await w.ana.athletes(w.openSlug, "tavi", []);
      await w.ana.answer(ids[0]!, "6");
      await w.ana.answer(ids[2]!, tavi!.athleteId);
      await w.bob.answer(ids[0]!, "5");
      await w.cleo.answer(ids[0]!, "6");
      await w.winFinal(tavi!);
      const open = await w.ana.find(w.openSlug);
      expect(open).toMatchObject({ rankedAt: null, athletes: [], finals: [] });

      await w.moveFirstEvent(new Date(Date.now() - 60_000).toISOString());
      const locked = await w.ana.find(w.openSlug);
      expect(locked?.finals).toMatchObject([
        { family: "sprint", medallists: [{ athleteId: tavi!.athleteId, rank: 1, team: false }] },
      ]);
      expect(locked?.questions[0]).toMatchObject({ rightAnswers: null, awarded: null });
      expect(await w.ana.ranking(w.openSlug, page)).toEqual({ players: 0, lines: [] });

      await w.validate(ids[0]!, ["6"], { "6": 1000, "5": 800 });
      await w.validate(ids[2]!, [tavi!.athleteId], { [tavi!.athleteId]: 1000 });
      const mine = await w.bob.find(w.openSlug);
      expect(mine?.questions[0]).toMatchObject({ rightAnswers: ["6"], awarded: 800 });
      // Validated, without an answer of the player.
      expect(mine?.questions[2]).toMatchObject({ rightAnswers: [tavi!.athleteId], awarded: null });
      expect(mine?.questions[1]).toMatchObject({ rightAnswers: null, awarded: null });
      expect(mine?.athletes).toEqual([
        { athleteId: tavi!.athleteId, name: "Tavi Démo", countryCode: "JAM" },
      ]);

      const ranking = await w.bob.ranking(w.openSlug, page);
      expect(ranking.players).toBe(3);
      expect(ranking.lines).toMatchObject([
        { line: 1, rank: 1, pseudo: w.pseudos.ana, outfit: TEST_OUTFIT, points: 2000, isMe: false },
        {
          line: 2,
          rank: 2,
          pseudo: w.pseudos.cleo,
          outfit: TEST_OUTFIT,
          points: 1000,
          isMe: false,
        },
        { line: 3, rank: 3, pseudo: w.pseudos.bob, outfit: TEST_OUTFIT, points: 800, isMe: true },
      ]);
      const first = await w.bob.ranking(w.openSlug, { offset: 0, limit: 1 });
      expect(first.lines.map((l) => l.line)).toEqual([1, 3]);

      await w.blockCleo();
      const left = await w.ana.ranking(w.openSlug, page);
      expect(left.lines.map((l) => [l.rank, l.pseudo])).toEqual([
        [1, w.pseudos.ana],
        [2, w.pseudos.bob],
      ]);
    });

    it("refuses what does not answer the question", async () => {
      const w = await world();
      const ids = (await w.ana.find(w.openSlug))!.questions.map((q) => q.id);
      const invalid = { code: "PENTATHLON_ANSWER_INVALID" };
      await expect(w.ana.answer(ids[0]!, "1000")).rejects.toMatchObject(invalid);
      await expect(w.ana.answer(ids[1]!, "Douze")).rejects.toMatchObject(invalid);
      await expect(w.ana.answer(ids[2]!, crypto.randomUUID())).rejects.toMatchObject(invalid);
      await expect(w.ana.answer(ids[3]!, "licorne")).rejects.toMatchObject(invalid);
      await expect(w.ana.answer(ids[4]!, "maybe")).rejects.toMatchObject(invalid);
    });

    it("finds the entered athletes by name or country, the best known first", async () => {
      const w = await world();
      const names = async (query: string, countries: string[] = []) =>
        (await w.ana.athletes(w.openSlug, query, countries)).map((a) => a.name);
      expect(await names("")).toEqual(["Tavi Démo", "Éléa Démo"]);
      expect(await names("ELEA")).toEqual(["Éléa Démo"]);
      expect(await names("jamaïque", ["JAM"])).toEqual(["Tavi Démo"]);
      expect(await names("personne")).toEqual([]);
      expect((await w.ana.athletes(w.openSlug, "elea", []))[0]).toMatchObject({
        countryCode: "FRA",
        disciplines: ["100 m"],
      });
    });

    it("shows and takes nothing before the opening, nor for an unknown question", async () => {
      const w = await world();
      expect(await w.ana.find(w.soonSlug)).toBeNull();
      expect(await w.ana.find("nulle-part-9999")).toBeNull();
      expect(await w.ana.athletes(w.soonSlug, "", [])).toEqual([]);
      const notOpen = { code: "PENTATHLON_NOT_OPEN" };
      await expect(w.ana.answer(crypto.randomUUID(), "6")).rejects.toMatchObject(notOpen);
      await expect(w.ana.answer("pas-un-id", "6")).rejects.toMatchObject(notOpen);
    });
  });
}
