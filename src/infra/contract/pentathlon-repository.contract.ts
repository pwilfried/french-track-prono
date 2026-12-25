import { describe, expect, it } from "vitest";

import type { PentathlonRepository } from "@/application/pentathlon";

export type PentathlonWorld = {
  ana: PentathlonRepository;
  bob: PentathlonRepository;
  /**
   * An open pentathlon: a number, a choice (« Aucun », « Un seul »), an athlete, a family, a yes
   * or no. « Éléa Démo » (FRA) and « Tavi Démo » (JAM, better known) are entered in the 100 m.
   */
  openSlug: string;
  /** A published pentathlon that opens in 30 days. */
  soonSlug: string;
  /** Moves the first event of the open pentathlon to this instant (ISO). */
  moveFirstEvent: (startsAt: string) => Promise<void>;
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
