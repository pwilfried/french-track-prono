import { describe, expect, it } from "vitest";

import type { AdminPushRepository, PushOpenRepository } from "@/application/admin-push";

/** `admin` acts as an admin; `player` as an ordinary player; `opens` as a device, no identity. */
export type AdminPushWorld = {
  admin: AdminPushRepository;
  player: AdminPushRepository;
  opens: PushOpenRepository;
  /** The token a device receives with the notification of this send. */
  giveToken: (pushId: string) => string;
};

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

    it("counts an opening once per device, and nothing for an unknown token", async () => {
      const { admin, opens, giveToken } = await world();
      const id = (await admin.schedule(input, true)) as string;
      const opened = async () => {
        const history = await admin.history(50);
        if (history === "not_admin") throw new Error("the admin reads the history");
        return history.find((h) => h.id === id)?.opened;
      };
      expect(await opened()).toBe(0);
      const [first, second] = [giveToken(id), giveToken(id)];
      await opens.record(first);
      await opens.record(first);
      await opens.record("f".repeat(64));
      expect(await opened()).toBe(1);
      await opens.record(second);
      expect(await opened()).toBe(2);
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
