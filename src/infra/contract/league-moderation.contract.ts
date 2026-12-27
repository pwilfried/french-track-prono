import { describe, expect, it } from "vitest";

import type { LeagueModerationRepository } from "@/application/league-moderation";
import type { LeagueRepository } from "@/application/leagues";

import { TEST_OUTFIT } from "./test-player";

export type ModerationWorld = {
  /** Two players, the first creates public leagues. */
  creator: LeagueRepository;
  reporter: LeagueRepository;
  admin: LeagueModerationRepository;
  /** A player who is not admin, trying to moderate. */
  notAdmin: LeagueModerationRepository;
  /** A competition not finished, that a league is created on (#614). */
  competitionSlug: string;
  /** The player has done nothing for 30 days. */
  makeIdle: (userId: string) => void;
};

async function profileOf(w: ModerationWorld, leagueId: string) {
  const read = await w.admin.profile(leagueId);
  if (typeof read === "string") throw new Error(read);
  return read;
}
const ownerOf = async (w: ModerationWorld, leagueId: string) =>
  (await profileOf(w, leagueId)).ownerId;

/** Contract of the LeagueModerationRepository port (#321), run against the fake AND Supabase. */
export function leagueModerationContract(name: string, world: () => Promise<ModerationWorld>) {
  describe(`LeagueModerationRepository contract: ${name}`, () => {
    it("lists a reported public league once per player, then renames it and clears its reports", async () => {
      const w = await world();
      const league = await w.creator.create(
        `Douteuse ${crypto.randomUUID().slice(0, 6)}`,
        [w.competitionSlug],
        true,
      );

      expect(await w.reporter.report(league.id)).toBe("reported");
      expect(await w.reporter.report(league.id)).toBe("reported");
      const listed = await w.admin.list();
      expect(listed !== "not_admin" && listed.find((l) => l.id === league.id)).toMatchObject({
        name: league.name,
        isPublic: true,
        reportCount: 1,
        memberCount: 1,
      });

      expect(await w.admin.rename(league.id, "Les Gazelles")).toBe("done");
      expect((await w.creator.listMine()).find((l) => l.id === league.id)?.name).toBe(
        "Les Gazelles",
      );
      const after = await w.admin.list();
      expect(after !== "not_admin" && after.find((l) => l.id === league.id)?.reportCount).toBe(0);
    });

    it("dismisses the reports of a league, which stays as it is", async () => {
      const w = await world();
      const league = await w.creator.create(
        `Innocente ${crypto.randomUUID().slice(0, 6)}`,
        [w.competitionSlug],
        true,
      );
      await w.reporter.report(league.id);

      expect(await w.admin.dismissReports(league.id)).toBe("done");
      const listed = await w.admin.list();
      expect(listed !== "not_admin" && listed.find((l) => l.id === league.id)).toMatchObject({
        name: league.name,
        reportCount: 0,
      });
    });

    it("keeps a dismissed league out of the reports of the same player, until it is renamed", async () => {
      const w = await world();
      const league = await w.creator.create(
        `Reclassée ${crypto.randomUUID().slice(0, 6)}`,
        [w.competitionSlug],
        true,
      );
      const reportCount = async () => {
        const listed = await w.admin.list();
        return listed !== "not_admin" && listed.find((l) => l.id === league.id)?.reportCount;
      };
      await w.reporter.report(league.id);
      await w.admin.dismissReports(league.id);

      expect(await w.reporter.report(league.id)).toBe("reported");
      expect(await reportCount()).toBe(0);

      await w.admin.rename(league.id, "Les Gazelles");
      await w.reporter.report(league.id);
      expect(await reportCount()).toBe(1);
    });

    it("reads the members, removes one, never the owner", async () => {
      const w = await world();
      const league = await w.creator.create(
        `Club ${crypto.randomUUID().slice(0, 6)}`,
        [w.competitionSlug],
        true,
      );
      expect((await w.reporter.joinPublic(league.id)).outcome).toBe("joined");

      // Everything its ranking counts comes with the members (#1311).
      const counting = async () => {
        const read = await w.admin.counting(league.id);
        if (typeof read === "string") throw new Error(read);
        return read;
      };
      const before = await counting();
      expect(before).toMatchObject({ competitionSlugs: [w.competitionSlug], plays: [] });
      expect(Object.keys(before.competitionAddedAt ?? {})).toEqual([w.competitionSlug]);
      expect(before.members).toHaveLength(2);
      const ownerId = await ownerOf(w, league.id);
      const owner = before.members.find((m) => m.userId === ownerId);
      const other = before.members.find((m) => m.userId !== ownerId);
      expect(other).toMatchObject({
        pseudo: expect.any(String),
        outfit: TEST_OUTFIT,
        joinedAt: expect.any(String),
      });

      expect(await w.admin.removeMember(league.id, owner!.userId)).toBe("owner");
      expect(await w.admin.removeMember(league.id, other!.userId)).toBe("done");
      expect(await w.admin.removeMember(league.id, other!.userId)).toBe("unknown");
      // Gone, the member keeps their place in the ranking (#1202).
      const after = await counting();
      expect(after.members.filter((m) => !m.leftAt)).toHaveLength(1);
      expect(after.members).toHaveLength(2);
      expect(await w.admin.counting(crypto.randomUUID())).toBe("unknown");
      expect(await w.admin.profile(crypto.randomUUID())).toBe("unknown");
    });

    it("gives the league of an inactive admin to an active member, once", async () => {
      const w = await world();
      const league = await w.creator.create(
        `Relais ${crypto.randomUUID().slice(0, 6)}`,
        [w.competitionSlug],
        true,
      );
      await w.reporter.joinPublic(league.id);
      const listed = async () => {
        const all = await w.admin.list();
        return all !== "not_admin" && all.find((l) => l.id === league.id)?.ownerIdle;
      };
      const before = await profileOf(w, league.id);
      expect(before).toMatchObject({
        name: league.name,
        isPublic: true,
        isOfficial: false,
        closed: false,
        reports: 0,
      });
      expect(before.jokers).toBeGreaterThan(0);
      expect(before.activity).toHaveLength(2);
      const former = before.ownerId;
      const heir = before.activity.find((m) => m.userId !== former)!;
      expect(heir).toMatchObject({ idle: false, suspended: false, predictions: 0 });

      // While its admin is active, the league stays theirs.
      expect(await listed()).toBe(false);
      expect(await w.admin.setAdmin(league.id, heir.userId)).toBe("has_admin");

      w.makeIdle(former);
      expect(await listed()).toBe(true);
      const idle = await profileOf(w, league.id);
      expect(idle.activity.find((m) => m.userId === former)?.idle).toBe(true);
      expect(await w.admin.setAdmin(league.id, former)).toBe("refused");
      expect(await w.admin.setAdmin(league.id, crypto.randomUUID())).toBe("unknown");
      expect(await w.admin.setAdmin(crypto.randomUUID(), heir.userId)).toBe("unknown");
      expect(await w.admin.setAdmin(league.id, heir.userId)).toEqual({ line: expect.any(String) });

      const after = await profileOf(w, league.id);
      expect(after.ownerId).toBe(heir.userId);
      expect(after.activity).toHaveLength(2);
      expect(await listed()).toBe(false);
      expect(await w.admin.setAdmin(league.id, heir.userId)).toBe("has_admin");
    });

    it("makes one public league official at a time, then none", async () => {
      const w = await world();
      const make = (isPublic: boolean) =>
        w.creator.create(
          `Podcast ${crypto.randomUUID().slice(0, 6)}`,
          [w.competitionSlug],
          isPublic,
        );
      const [first, second, hidden] = [await make(true), await make(true), await make(false)];
      const officials = async () => {
        const all = await w.admin.list();
        return all === "not_admin" ? all : all.filter((l) => l.isOfficial).map((l) => l.id);
      };

      expect(await w.admin.setOfficial(first.id, true)).toMatchObject({ line: expect.any(String) });
      expect(await w.admin.setOfficial(first.id, true)).toBe("unchanged");
      expect(await officials()).toEqual([first.id]);
      expect(await w.admin.setOfficial(hidden.id, true)).toBe("refused");
      expect(await w.admin.setOfficial(crypto.randomUUID(), true)).toBe("unknown");

      expect(await w.admin.setOfficial(second.id, true)).toEqual({
        line: expect.any(String),
        former: first.name,
      });
      expect(await officials()).toEqual([second.id]);
      expect((await profileOf(w, second.id)).isOfficial).toBe(true);
      expect((await profileOf(w, first.id)).isOfficial).toBe(false);
      const discover = await w.reporter.listPublic();
      expect(discover.filter((l) => l.isOfficial).map((l) => l.id)).toEqual([second.id]);

      expect(await w.admin.setOfficial(second.id, false)).toEqual({
        line: expect.any(String),
        former: null,
      });
      expect(await officials()).toEqual([]);
    });

    it("lets a player run the league they created, except while it is official", async () => {
      const w = await world();
      const league = await w.creator.create(
        `Auditeurs ${crypto.randomUUID().slice(0, 6)}`,
        [w.competitionSlug],
        true,
      );
      await w.reporter.joinPublic(league.id);
      const ownerId = await ownerOf(w, league.id);
      const member = (await profileOf(w, league.id)).activity.find((m) => m.userId !== ownerId)!;

      await w.admin.setOfficial(league.id, true);
      expect(await w.creator.removeMember(league.id, member.userId)).toBe("not_owner");
      expect(await w.creator.handOver(league.id, member.userId)).toBe("not_owner");
      expect(await w.creator.leave(league.id)).toBe("official");
      expect(await w.creator.changeCode(league.id)).toEqual({ outcome: "not_owner" });
      expect(await w.creator.closeLeague(league.id)).toBe("not_owner");
      expect(await w.creator.reopenLeague(league.id)).toBe("not_owner");
      expect(await w.reporter.leave(league.id)).toBe("left");
      expect(await w.creator.leave(league.id)).toBe("official");

      await w.admin.setOfficial(league.id, false);
      expect(await w.creator.leave(league.id)).toBe("left");
      expect(await w.admin.profile(league.id)).toBe("unknown");
    });

    it("deletes a league", async () => {
      const w = await world();
      const league = await w.creator.create("À supprimer", [w.competitionSlug], true);
      await w.reporter.report(league.id);

      expect(await w.admin.remove(league.id)).toBe("done");

      expect((await w.creator.listMine()).some((l) => l.id === league.id)).toBe(false);
      expect(await w.admin.remove(league.id)).toBe("unknown");
    });

    it("refuses to report a private league", async () => {
      const w = await world();
      const league = await w.creator.create("Privée", [w.competitionSlug], false);

      expect(await w.reporter.report(league.id)).toBe("unknown");
    });

    it("refuses a player who is not admin", async () => {
      const w = await world();
      const league = await w.creator.create("Intouchable", [w.competitionSlug], true);

      expect(await w.notAdmin.list()).toBe("not_admin");
      expect(await w.notAdmin.counting(league.id)).toBe("not_admin");
      expect(await w.notAdmin.profile(league.id)).toBe("not_admin");
      expect(await w.notAdmin.setAdmin(league.id, crypto.randomUUID())).toBe("not_admin");
      expect(await w.notAdmin.setOfficial(league.id, true)).toBe("not_admin");
      expect(await w.notAdmin.dismissReports(league.id)).toBe("not_admin");
      expect(await w.notAdmin.rename(league.id, "Autre")).toBe("not_admin");
      expect(await w.notAdmin.remove(league.id)).toBe("not_admin");
    });
  });
}
