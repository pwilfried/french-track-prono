import { describe, expect, it } from "vitest";

import type { ManagerMercatoAdminRepository } from "@/application/manager-mercatos-admin";

export type ManagerMercatoAdminWorld = {
  admin: ManagerMercatoAdminRepository;
  notAdmin: ManagerMercatoAdminRepository;
  /**
   * A Manager league whose first round ended two hours ago and was not closed (a stuck round),
   * with two participants: one holds a bid, the other has not bid yet.
   */
  newStuckLeague(): Promise<{ leagueId: string }>;
};

/** Contract of the ManagerMercatoAdminRepository port (#1314), run against the fake AND Supabase. */
export function managerMercatoAdminContract(
  name: string,
  world: () => Promise<ManagerMercatoAdminWorld>,
) {
  describe(`ManagerMercatoAdminRepository contract: ${name}`, () => {
    it("tells the participants apart by bid or not yet, with no amount", async () => {
      const w = await world();
      const { leagueId } = await w.newStuckLeague();
      const statuses = await w.admin.statuses(leagueId);
      expect(statuses !== "not_admin" && [...statuses].sort()).toEqual(["bid", "not_yet"]);
    });

    it("refuses someone who is not an admin", async () => {
      const w = await world();
      const { leagueId } = await w.newStuckLeague();
      expect(await w.notAdmin.statuses(leagueId)).toBe("not_admin");
      expect(await w.notAdmin.rerun(leagueId)).toEqual({ ok: false, reason: "not_admin" });
    });

    it("closes the stuck round, and a second run closes nothing", async () => {
      const w = await world();
      const { leagueId } = await w.newStuckLeague();
      const first = await w.admin.rerun(leagueId);
      expect(first.ok && first.closed).toBeGreaterThanOrEqual(1);
      expect(await w.admin.rerun(leagueId)).toEqual({ ok: true, closed: 0 });
    });

    it("says when the league is unknown", async () => {
      const w = await world();
      expect(await w.admin.rerun(crypto.randomUUID())).toEqual({ ok: false, reason: "unknown" });
    });
  });
}
