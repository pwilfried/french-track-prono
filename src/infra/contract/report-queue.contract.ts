import { describe, expect, it } from "vitest";

import type { ReportQueueRepository } from "@/application/report-queue";

/** Nothing is reported yet; each report below is on a thing of `authorId`, but the last one. */
export type ReportQueueWorld = {
  admin: ReportQueueRepository;
  notAdmin: ReportQueueRepository;
  authorId: string;
  authorPseudo: string;
  adminAuthorId: string;
  /** « Revanche ? » under a streak, in the league « Les Foulées », by two players; its id. */
  reportMessage(): Promise<string>;
  /** Their public league « Les Foulées », by one player; its id. */
  reportLeague(): Promise<string>;
  /** Their pseudo, as an advertisement, by one player. */
  reportPseudo(): Promise<void>;
  /** The public league of an admin; its id. */
  reportAdminLeague(): Promise<string>;
};

/** Contract of the ReportQueueRepository port (#1925), run against the fake AND Supabase. */
export function reportQueueContract(name: string, world: () => Promise<ReportQueueWorld>) {
  describe(`ReportQueueRepository contract: ${name}`, () => {
    it("gives the most reported thing first, with its author, then the others", async () => {
      const w = await world();
      expect(await w.admin.next(w.authorId)).toEqual({ left: 0, report: null });
      await w.reportPseudo();
      const id = await w.reportMessage();

      expect(await w.admin.next(w.authorId)).toEqual({
        left: 2,
        report: {
          kind: "message",
          id,
          code: "rematch",
          league: "Les Foulées",
          moment: "streak",
          players: 2,
          lastAt: expect.stringMatching(/Z$/),
          author: {
            id: w.authorId,
            pseudo: w.authorPseudo,
            joinedAt: expect.stringMatching(/Z$/),
            isAdmin: false,
            suspended: false,
            provisional: false,
            warnings: 0,
            suspensions: 0,
            lastSanctionAt: null,
          },
        },
      });

      expect(await w.admin.decide({ kind: "message", id }, "warn", "Message déplacé")).toEqual({
        line: expect.any(String),
        renamed: null,
      });
      expect(await w.admin.next(w.authorId)).toMatchObject({
        left: 1,
        report: {
          kind: "pseudo",
          id: w.authorId,
          code: "advertising",
          author: { warnings: 1, lastSanctionAt: expect.stringMatching(/Z$/) },
        },
      });
    });

    it("handles a report once", async () => {
      const w = await world();
      const id = await w.reportMessage();
      await w.admin.decide({ kind: "message", id }, "dismiss", null);
      expect(await w.admin.decide({ kind: "message", id }, "warn", "Motif")).toBe(
        "already_handled",
      );
      expect(await w.admin.next(w.authorId)).toEqual({ left: 0, report: null });
    });

    it("gives a neutral name to a league or to a player", async () => {
      const w = await world();
      const id = await w.reportLeague();
      await w.reportPseudo();
      expect(await w.admin.decide({ kind: "league", id }, "warn", "Nom déplacé")).toMatchObject({
        renamed: expect.stringMatching(/^Ligue \d{4}$/),
      });
      expect(
        await w.admin.decide({ kind: "pseudo", id: w.authorId }, "warn", "Pseudo trompeur"),
      ).toMatchObject({ renamed: expect.stringMatching(/^Joueur_\d{4,6}$/) });
    });

    it("suspends once at a time", async () => {
      const w = await world();
      const id = await w.reportMessage();
      const league = await w.reportLeague();
      await w.admin.decide({ kind: "message", id }, "suspend", "Récidive");
      expect(await w.admin.next(w.authorId)).toMatchObject({
        report: { kind: "league", author: { suspended: true, suspensions: 1 } },
      });
      expect(await w.admin.decide({ kind: "league", id: league }, "suspend", "Motif")).toBe(
        "already_suspended",
      );
    });

    it("renames the league of an admin without sanctioning them", async () => {
      const w = await world();
      const id = await w.reportAdminLeague();
      expect(await w.admin.next(w.adminAuthorId)).toMatchObject({
        report: { author: { isAdmin: true } },
      });
      expect(await w.admin.decide({ kind: "league", id }, "warn", "Motif")).toBe(
        "not_sanctionable",
      );
      expect(await w.admin.decide({ kind: "league", id }, "content", null)).toMatchObject({
        renamed: expect.stringMatching(/^Ligue \d{4}$/),
      });
    });

    it("refuses a player who is not admin", async () => {
      const w = await world();
      const id = await w.reportMessage();
      expect(await w.notAdmin.next()).toBe("not_admin");
      expect(await w.notAdmin.decide({ kind: "message", id }, "warn", "Motif")).toBe("not_admin");
    });
  });
}
