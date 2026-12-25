import { describe, expect, it } from "vitest";

import type { PentathlonAdminRepository } from "@/application/pentathlon-admin";
import type { PentathlonDraft } from "@/domain/pentathlon";

export type PentathlonAdminWorld = {
  admin: PentathlonAdminRepository;
  player: PentathlonAdminRepository;
  /** A competition whose first event starts in 40 days. */
  competitionSlug: string;
  /** A competition without any event. */
  emptySlug: string;
  /** Moves the first event of `competitionSlug` to this instant (ISO). */
  moveFirstEvent: (startsAt: string) => Promise<void>;
};

const day = (offsetDays: number) =>
  new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

const draft = (): PentathlonDraft => ({
  opensOn: day(10),
  questions: [
    {
      label: "Combien de médailles ?",
      answerType: "number",
      help: "Relais compris.",
      choices: null,
      points: 1000,
      pointsPerGap: 200,
    },
    {
      label: "Quel pays en tête ?",
      answerType: "country",
      help: null,
      choices: null,
      points: 1000,
      pointsPerGap: null,
    },
    {
      label: "Combien de records ?",
      answerType: "choice",
      help: null,
      choices: ["Aucun", "Un seul", "Deux ou plus"],
      points: 800,
      pointsPerGap: null,
    },
    {
      label: "Qui repart avec le plus de médailles ?",
      answerType: "athlete",
      help: null,
      choices: null,
      points: 1000,
      pointsPerGap: null,
    },
    {
      label: "Record du monde au 100 m ?",
      answerType: "yes_no",
      help: null,
      choices: null,
      points: 500,
      pointsPerGap: null,
    },
  ],
});

/** Contract of the PentathlonAdminRepository port (#2339), run against the fake AND Supabase. */
export function pentathlonAdminRepositoryContract(
  name: string,
  world: () => Promise<PentathlonAdminWorld>,
) {
  describe(`PentathlonAdminRepository contract: ${name}`, () => {
    it("saves a draft, reads it back in order, publishes it and then refuses any change", async () => {
      const w = await world();
      expect(await w.admin.find(w.competitionSlug)).toBeNull();

      await w.admin.save(w.competitionSlug, draft());
      const saved = await w.admin.find(w.competitionSlug);
      expect(saved).toMatchObject({ ...draft(), publishedAt: null });
      expect(saved?.lockAt).not.toBeNull();

      await w.admin.publish(w.competitionSlug);
      expect((await w.admin.find(w.competitionSlug))?.publishedAt).not.toBeNull();
      await expect(w.admin.save(w.competitionSlug, draft())).rejects.toMatchObject({
        code: "PENTATHLON_PUBLISHED",
      });
      await expect(w.admin.publish(w.competitionSlug)).rejects.toMatchObject({
        code: "PENTATHLON_PUBLISHED",
      });
    });

    it("lets the lock follow the first event", async () => {
      const w = await world();
      await w.admin.save(w.competitionSlug, draft());
      const startsAt = new Date(Date.now() + 41 * 86_400_000);
      startsAt.setUTCSeconds(0, 0);
      await w.moveFirstEvent(startsAt.toISOString());
      const lockAt = (await w.admin.find(w.competitionSlug))?.lockAt;
      expect(lockAt && new Date(lockAt).getTime()).toBe(startsAt.getTime());
    });

    it("refuses to publish without a draft, without an event, or opening after the lock", async () => {
      const w = await world();
      await expect(w.admin.publish(w.emptySlug)).rejects.toMatchObject({
        code: "PENTATHLON_NOT_FOUND",
      });
      await w.admin.save(w.emptySlug, draft());
      await expect(w.admin.publish(w.emptySlug)).rejects.toMatchObject({
        code: "PENTATHLON_OPENING_INVALID",
      });
      await w.admin.save(w.competitionSlug, { ...draft(), opensOn: day(60) });
      await expect(w.admin.publish(w.competitionSlug)).rejects.toMatchObject({
        code: "PENTATHLON_OPENING_INVALID",
      });
    });

    it("refuses a player and an unknown competition", async () => {
      const w = await world();
      await expect(w.player.find(w.competitionSlug)).rejects.toMatchObject({ code: "NOT_ADMIN" });
      await expect(w.player.save(w.competitionSlug, draft())).rejects.toMatchObject({
        code: "NOT_ADMIN",
      });
      await expect(w.admin.find("nulle-part-9999")).rejects.toMatchObject({
        code: "COMPETITION_NOT_FOUND",
      });
    });
  });
}
