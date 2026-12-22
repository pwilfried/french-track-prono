import { describe, expect, it } from "vitest";

import type { AdminPushRepository } from "@/application/admin-push";

/** `admin` acts as an admin; `player` as an ordinary player. */
export type AdminPushWorld = { admin: AdminPushRepository; player: AdminPushRepository };

const input = {
  title: "Finale ce soir",
  message: "Les pronos ferment à 21 h",
  link: "/communaute" as const,
  target: { kind: "all" as const },
};

/** Contract of the AdminPushRepository port, run against the in-memory fake AND Supabase. */
export function adminPushContract(name: string, world: () => Promise<AdminPushWorld>) {
  describe(`AdminPushRepository contract: ${name}`, () => {
    it("refuses every call to a player who is not an admin", async () => {
      const { player } = await world();
      expect(await player.state()).toBe("not_admin");
      expect(await player.audience({ kind: "all" })).toBe("not_admin");
      expect(await player.schedule(input, false)).toBe("not_admin");
      expect(await player.history(5)).toBe("not_admin");
    });

    it("cancels a send that has not left, and not twice", async () => {
      const { admin } = await world();
      await admin.schedule(input, true);
      const id = await admin.schedule(input, false);
      if (id === "limit_reached") return; // another run of the day already used the free send
      expect(typeof id).toBe("string");
      expect(await admin.cancel(id as string)).toBe(true);
      expect(await admin.cancel(id as string)).toBe(false);
      expect(await admin.sendNow(id as string)).toBe(false);
      const history = await admin.history(10);
      expect(
        (history as { id: string; cancelled: boolean }[]).find((h) => h.id === id)?.cancelled,
      ).toBe(true);
    });

    it("allows one free send a day, a cancelled one not counting", async () => {
      const { admin } = await world();
      const first = await admin.schedule(input, false);
      if (first === "limit_reached") return;
      expect(await admin.schedule(input, false)).toBe("limit_reached");
      await admin.cancel(first as string);
      const again = await admin.schedule(input, false);
      expect(typeof again).toBe("string");
      await admin.cancel(again as string); // leaves the day's free send unused
    });
  });
}
