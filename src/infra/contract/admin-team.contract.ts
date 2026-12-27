import { describe, expect, it } from "vitest";

import type { AdminTeamRepository } from "@/application/admin-team";
import { UseCaseError, type ErrorCode } from "@/application/errors";

/**
 * The owner (second factor on), an admin who is not the owner, a player `fan` and a suspended
 * player, each with their own session. `logged` counts the security lines of a kind about a player.
 */
export type AdminTeamWorld = {
  owner: AdminTeamRepository;
  admin: AdminTeamRepository;
  fan: AdminTeamRepository;
  ids: { owner: string; admin: string; fan: string };
  pseudos: { fan: string; suspended: string };
  logged: (kind: "add_admin" | "remove_admin", userId: string) => Promise<number>;
};

async function codeOf(run: Promise<unknown>): Promise<ErrorCode | null> {
  try {
    await run;
  } catch (error) {
    if (error instanceof UseCaseError) return error.code;
    throw error;
  }
  return null;
}

/** Contract of the AdminTeamRepository port (#1297), run against the in-memory fake AND Supabase. */
export function adminTeamContract(name: string, world: () => Promise<AdminTeamWorld>) {
  describe(`AdminTeamRepository contract: ${name}`, () => {
    it("shows the team to an admin, the owner as owner, and hides it from a player", async () => {
      const w = await world();

      const team = await w.admin.list();
      expect(team.find((m) => m.id === w.ids.owner)).toMatchObject({ role: "owner" });
      expect(team.find((m) => m.id === w.ids.admin)).toMatchObject({ role: "admin" });
      expect(team.some((m) => m.id === w.ids.fan)).toBe(false);
      expect(await codeOf(w.fan.list())).toBe("NOT_ADMIN");
    });

    it("lets the owner add a player by pseudo, logged, and says why a pseudo cannot be", async () => {
      const w = await world();

      expect(await codeOf(w.owner.add("Nobody here at all"))).toBe("ADMIN_PLAYER_UNKNOWN");
      expect(await codeOf(w.owner.add(w.pseudos.suspended))).toBe("ADMIN_PLAYER_SUSPENDED");
      await w.owner.add(w.pseudos.fan.toUpperCase());

      expect((await w.owner.list()).some((m) => m.id === w.ids.fan)).toBe(true);
      expect(await w.logged("add_admin", w.ids.fan)).toBe(1);
      expect(await codeOf(w.owner.add(w.pseudos.fan))).toBe("ADMIN_ALREADY");
    });

    it("lets only the owner add or remove an admin", async () => {
      const w = await world();

      expect(await codeOf(w.admin.add(w.pseudos.fan))).toBe("NOT_OWNER");
      expect(await codeOf(w.admin.remove(w.ids.owner))).toBe("NOT_OWNER");
      expect(await codeOf(w.fan.add(w.pseudos.fan))).toBe("NOT_OWNER");
      expect(await w.logged("add_admin", w.ids.fan)).toBe(0);
    });

    it("lets the owner remove an admin, logged, but never themselves", async () => {
      const w = await world();

      expect(await codeOf(w.owner.remove(w.ids.owner))).toBe("OWNER_NOT_REMOVABLE");
      expect(await codeOf(w.owner.remove(w.ids.fan))).toBe("ADMIN_UNKNOWN");
      await w.owner.remove(w.ids.admin);

      expect((await w.owner.list()).some((m) => m.id === w.ids.admin)).toBe(false);
      expect(await w.logged("remove_admin", w.ids.admin)).toBe(1);
    });
  });
}
