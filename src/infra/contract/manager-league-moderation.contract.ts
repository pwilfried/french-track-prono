import { describe, expect, it } from "vitest";

import type { ManagerLeagueModerationRepository } from "@/application/manager-league-moderation";

export type ManagerModerationWorld = {
  admin: ManagerLeagueModerationRepository;
  notAdmin: ManagerLeagueModerationRepository;
  /**
   * A Manager league with this name, a budget of 100, its mercato not open, its creator and one
   * other participant without athletes.
   */
  newLeague(name: string): Promise<{ leagueId: string; ownerId: string; memberId: string }>;
};

const tag = () => `Zg${crypto.randomUUID().slice(0, 6)}`;

const byId = async (repository: ManagerLeagueModerationRepository, id: string) => {
  const list = await repository.list();
  return list === "not_admin" ? "not_admin" : (list.find((l) => l.id === id) ?? null);
};

/** Contract of the ManagerLeagueModerationRepository port (#1213), run against the fake AND Supabase. */
export function managerLeagueModerationContract(
  name: string,
  world: () => Promise<ManagerModerationWorld>,
) {
  describe(`ManagerLeagueModerationRepository contract: ${name}`, () => {
    it("lists a league with its participants and its mercato not open yet", async () => {
      const w = await world();
      const t = tag();
      const { leagueId } = await w.newLeague(`Ligue ${t}`);
      expect(await byId(w.admin, leagueId)).toMatchObject({
        name: `Ligue ${t}`,
        memberCount: 2,
        state: { kind: "waiting" },
      });
    });

    it("gives the participants, the creator first, with their team and budget left", async () => {
      const w = await world();
      const { leagueId, ownerId, memberId } = await w.newLeague(`Effectif ${tag()}`);
      const members = await w.admin.members(leagueId);
      expect(
        members !== "not_admin" &&
          members.map(({ userId, isOwner, teamSize, budgetLeft }) => ({
            userId,
            isOwner,
            teamSize,
            budgetLeft,
          })),
      ).toEqual([
        { userId: ownerId, isOwner: true, teamSize: 0, budgetLeft: 100 },
        { userId: memberId, isOwner: false, teamSize: 0, budgetLeft: 100 },
      ]);
    });

    it("renames a league", async () => {
      const w = await world();
      const t = tag();
      const { leagueId } = await w.newLeague(`Avant ${t}`);
      expect(await w.admin.rename(leagueId, `Après ${t}`)).toBe("done");
      expect(await byId(w.admin, leagueId)).toMatchObject({ name: `Après ${t}` });
    });

    it("removes a participant, never the creator", async () => {
      const w = await world();
      const { leagueId, ownerId, memberId } = await w.newLeague(`Retrait ${tag()}`);
      expect(await w.admin.removeMember(leagueId, ownerId)).toBe("owner");
      expect(await w.admin.removeMember(leagueId, memberId)).toBe("done");
      expect(await w.admin.removeMember(leagueId, memberId)).toBe("unknown");
      expect(await byId(w.admin, leagueId)).toMatchObject({ memberCount: 1 });
    });

    it("deletes a league", async () => {
      const w = await world();
      const { leagueId } = await w.newLeague(`Fin ${tag()}`);
      expect(await w.admin.remove(leagueId)).toBe("done");
      expect(await byId(w.admin, leagueId)).toBeNull();
      expect(await w.admin.remove(leagueId)).toBe("unknown");
    });

    it("refuses a player who is not admin", async () => {
      const w = await world();
      const { leagueId, memberId } = await w.newLeague(`Cible ${tag()}`);
      expect(await w.notAdmin.list()).toBe("not_admin");
      expect(await w.notAdmin.members(leagueId)).toBe("not_admin");
      expect(await w.notAdmin.rename(leagueId, "Pirate")).toBe("not_admin");
      expect(await w.notAdmin.removeMember(leagueId, memberId)).toBe("not_admin");
      expect(await w.notAdmin.remove(leagueId)).toBe("not_admin");
    });
  });
}
