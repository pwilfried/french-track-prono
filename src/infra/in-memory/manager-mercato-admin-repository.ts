import type {
  ManagerMercatoAdminRepository,
  MercatoParticipantStatus,
} from "@/application/manager-mercatos-admin";

type StoredMercato = {
  statuses: MercatoParticipantStatus[];
  /** Rounds over and not closed yet: a rerun closes them all, once. */
  dueRounds: number;
};

/**
 * Test double of the ManagerMercatoAdminRepository port (#1314): one store, a session per admin
 * or not. Like the database, it keeps no amount; `reruns` is the log of the reruns.
 */
export function createInMemoryManagerMercatoAdminStore() {
  const all = new Map<string, StoredMercato>();
  const reruns: string[] = [];
  return {
    reruns,
    add(leagueId: string, mercato: StoredMercato) {
      all.set(leagueId, { statuses: [...mercato.statuses], dueRounds: mercato.dueRounds });
    },
    session({ isAdmin }: { isAdmin: boolean }): ManagerMercatoAdminRepository {
      return {
        async statuses(leagueId) {
          if (!isAdmin) return "not_admin";
          return [...(all.get(leagueId)?.statuses ?? [])];
        },
        async rerun(leagueId) {
          if (!isAdmin) return { ok: false, reason: "not_admin" };
          const mercato = all.get(leagueId);
          if (!mercato) return { ok: false, reason: "unknown" };
          const closed = mercato.dueRounds;
          mercato.dueRounds = 0;
          reruns.push(leagueId);
          return { ok: true, closed };
        },
      };
    },
  };
}
