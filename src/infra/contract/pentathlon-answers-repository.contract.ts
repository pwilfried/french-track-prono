import { describe, expect, it } from "vitest";

import type { PentathlonAnswersRepository } from "@/application/pentathlon-answers";

export type PentathlonAnswersWorld = {
  admin: PentathlonAnswersRepository;
  player: PentathlonAnswersRepository;
  /**
   * A published pentathlon whose first event has started: a number (1 000 points, 200 per gap),
   * a country, a choice (« Aucun », « Un seul »), an athlete, yes or no. One player answered « 6 »
   * to the first question. Its 100 m final: « Tavi Démo » (JAM) first, « Éléa Démo » (FRA) second.
   */
  lockedSlug: string;
  /** The same, whose first event is still ahead. */
  openSlug: string;
  /** A competition without any published pentathlon. */
  emptySlug: string;
  /** The points stored for the answer « 6 » to this question. */
  pointsOfSix: (questionId: string) => Promise<number | null>;
};

/** Contract of the PentathlonAnswersRepository port (#2340), run against the fake AND Supabase. */
export function pentathlonAnswersRepositoryContract(
  name: string,
  world: () => Promise<PentathlonAnswersWorld>,
) {
  describe(`PentathlonAnswersRepository contract: ${name}`, () => {
    it("reads the questions, the answers given and the podiums, then stores right answers, points and ranking", async () => {
      const w = await world();
      const sheet = (await w.admin.find(w.lockedSlug))!;
      expect(sheet).toMatchObject({ rankedAt: null, players: 1, athletes: [] });
      expect(sheet.questions.map((q) => q.answerType)).toEqual([
        "number",
        "country",
        "choice",
        "athlete",
        "yes_no",
      ]);
      expect(sheet.questions[0]).toMatchObject({
        points: 1000,
        pointsPerGap: 200,
        rightAnswers: null,
        given: ["6"],
      });
      expect(sheet.questions[2]?.choices).toEqual(["Aucun", "Un seul"]);
      expect(sheet.finals).toHaveLength(1);
      expect(sheet.finals[0]).toMatchObject({
        family: "sprint",
        medallists: [
          { name: "Tavi Démo", countryCode: "JAM", rank: 1, team: false },
          { name: "Éléa Démo", countryCode: "FRA", rank: 2, team: false },
        ],
      });

      const ids = sheet.questions.map((q) => q.id);
      const [tavi, elea] = sheet.finals[0]!.medallists.map((m) => m.athleteId);
      await w.admin.validate(ids[0]!, ["5"], { "6": 800 });
      expect(await w.pointsOfSix(ids[0]!)).toBe(800);
      await w.admin.validate(ids[0]!, ["6"], { "6": 1000 });
      expect(await w.pointsOfSix(ids[0]!)).toBe(1000);
      await w.admin.validate(ids[1]!, ["JAM", "USA"], {});
      await w.admin.validate(ids[2]!, ["Aucun"], {});
      await w.admin.validate(ids[3]!, [tavi!, elea!], {});
      await expect(w.admin.rank(w.lockedSlug)).rejects.toMatchObject({
        code: "PENTATHLON_ANSWERS_MISSING",
      });
      await w.admin.validate(ids[4]!, ["no"], {});
      await w.admin.rank(w.lockedSlug);
      const ranked = (await w.admin.find(w.lockedSlug))!;
      expect(ranked.questions.map((q) => q.rightAnswers)).toEqual([
        ["6"],
        ["JAM", "USA"],
        ["Aucun"],
        [tavi, elea],
        ["no"],
      ]);
      expect(ranked.athletes.map((a) => a.name).sort()).toEqual(["Tavi Démo", "Éléa Démo"]);
      expect(ranked.rankedAt).not.toBeNull();
      await w.admin.rank(w.lockedSlug);
      expect((await w.admin.find(w.lockedSlug))?.rankedAt).toBe(ranked.rankedAt);
    });

    it("refuses what is not a right answer, points missing, and a pentathlon still open", async () => {
      const w = await world();
      const ids = (await w.admin.find(w.lockedSlug))!.questions.map((q) => q.id);
      const invalid = { code: "PENTATHLON_RIGHT_ANSWER_INVALID" };
      await expect(w.admin.validate(ids[0]!, [], { "6": 0 })).rejects.toMatchObject(invalid);
      await expect(w.admin.validate(ids[0]!, ["5", "6"], { "6": 0 })).rejects.toMatchObject(
        invalid,
      );
      await expect(w.admin.validate(ids[3]!, [crypto.randomUUID()], {})).rejects.toMatchObject(
        invalid,
      );
      await expect(w.admin.validate(ids[0]!, ["6"], {})).rejects.toMatchObject({
        code: "PENTATHLON_ANSWERS_UNAVAILABLE",
      });
      const open = (await w.admin.find(w.openSlug))!;
      await expect(
        w.admin.validate(open.questions[0]!.id, ["6"], { "6": 1000 }),
      ).rejects.toMatchObject({ code: "PENTATHLON_STILL_OPEN" });
    });

    it("refuses a player, an unknown question and an unknown competition", async () => {
      const w = await world();
      const notAdmin = { code: "NOT_ADMIN" };
      const id = (await w.admin.find(w.lockedSlug))!.questions[0]!.id;
      await expect(w.player.find(w.lockedSlug)).rejects.toMatchObject(notAdmin);
      await expect(w.player.validate(id, ["6"], { "6": 1000 })).rejects.toMatchObject(notAdmin);
      await expect(w.player.rank(w.lockedSlug)).rejects.toMatchObject(notAdmin);
      expect(await w.admin.find(w.emptySlug)).toBeNull();
      const notFound = { code: "PENTATHLON_NOT_FOUND" };
      await expect(w.admin.rank(w.emptySlug)).rejects.toMatchObject(notFound);
      await expect(w.admin.validate(crypto.randomUUID(), ["6"], {})).rejects.toMatchObject(
        notFound,
      );
      await expect(w.admin.find("nulle-part-9999")).rejects.toMatchObject({
        code: "COMPETITION_NOT_FOUND",
      });
    });
  });
}
