import type {
  AdminManagerLeague,
  AdminManagerMember,
  ManagerLeagueModerationRepository,
} from "@/application/manager-league-moderation";

type StoredLeague = Omit<AdminManagerLeague, "memberCount"> & { members: AdminManagerMember[] };

type NewLeague = Pick<AdminManagerLeague, "id" | "name"> &
  Partial<Omit<AdminManagerLeague, "memberCount">> & { members?: AdminManagerMember[] };

/** Test double of the ManagerLeagueModerationRepository port: one store, a session per admin or not. */
export function createInMemoryManagerModerationStore(leagues: NewLeague[] = []) {
  const all = new Map<string, StoredLeague>();
  const add = (league: NewLeague) =>
    all.set(league.id, {
      isPublic: false,
      owner: null,
      createdAt: new Date().toISOString(),
      competitions: [],
      state: { kind: "waiting" },
      members: [],
      ...league,
    });
  leagues.forEach(add);
  return {
    add,
    session({ isAdmin }: { isAdmin: boolean }): ManagerLeagueModerationRepository {
      return {
        async list() {
          if (!isAdmin) return "not_admin";
          return [...all.values()]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map(({ members, ...league }) => ({ ...league, memberCount: members.length }));
        },
        async members(leagueId) {
          if (!isAdmin) return "not_admin";
          return (all.get(leagueId)?.members ?? []).map((m) => ({ ...m }));
        },
        async rename(leagueId, name) {
          if (!isAdmin) return "not_admin";
          const league = all.get(leagueId);
          if (!league) return "unknown";
          league.name = name;
          return "done";
        },
        async removeMember(leagueId, userId) {
          if (!isAdmin) return "not_admin";
          const league = all.get(leagueId);
          const member = league?.members.find((m) => m.userId === userId);
          if (!league || !member) return "unknown";
          if (member.isOwner) return "owner";
          league.members = league.members.filter((m) => m.userId !== userId);
          return "done";
        },
        async remove(leagueId) {
          if (!isAdmin) return "not_admin";
          return all.delete(leagueId) ? "done" : "unknown";
        },
      };
    },
  };
}
