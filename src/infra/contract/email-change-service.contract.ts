import { describe, expect, it } from "vitest";

import type { EmailChangeService } from "@/application/change-email";

export type EmailChangeWorld = {
  emails: EmailChangeService;
  /** The code sent to an address. */
  latestCode(email: string): Promise<string>;
  /** The address the player now signs in with. */
  currentEmail(): Promise<string>;
  /** True once the address has been told that the player's sign-in address changed (#1278). */
  alerted(email: string): Promise<boolean>;
  /** An address another player already uses. */
  takenEmail: string;
};

const newAddress = () => `moved-${crypto.randomUUID()}@example.test`;

/** Contract of the EmailChangeService port (#341, #1278), run against the fake AND Supabase. */
export function emailChangeContract(name: string, world: () => Promise<EmailChangeWorld>) {
  describe(`EmailChangeService contract: ${name}`, () => {
    it("moves the player to the new address once both codes are typed", async () => {
      const w = await world();
      const email = newAddress();
      const before = await w.currentEmail();

      expect(await w.emails.request(email)).toBe("sent");
      expect(await w.currentEmail()).toBe(before);

      expect(await w.emails.confirm(before, await w.latestCode(before))).toBe("waiting");
      expect(await w.currentEmail()).toBe(before);

      expect(await w.emails.confirm(email, await w.latestCode(email))).toBe("changed");
      expect(await w.currentEmail()).toBe(email);
    });

    it("keeps the old address without the code sent to it", async () => {
      const w = await world();
      const email = newAddress();
      const before = await w.currentEmail();
      await w.emails.request(email);

      expect(await w.emails.confirm(email, await w.latestCode(email))).toBe("waiting");
      expect(await w.currentEmail()).toBe(before);
    });

    it("warns the old address once the address has changed", async () => {
      const w = await world();
      const email = newAddress();
      const before = await w.currentEmail();
      await w.emails.request(email);
      await w.emails.confirm(before, await w.latestCode(before));
      await w.emails.confirm(email, await w.latestCode(email));

      expect(await w.alerted(before)).toBe(true);
    });

    it("refuses a wrong code", async () => {
      const w = await world();
      const email = newAddress();
      await w.emails.request(email);
      const right = await w.latestCode(email);

      expect(await w.emails.confirm(email, right === "000000" ? "111111" : "000000")).toBe(
        "invalid",
      );
    });

    it("refuses the two codes typed in the wrong order (#2367)", async () => {
      const w = await world();
      const email = newAddress();
      const before = await w.currentEmail();
      await w.emails.request(email);

      expect(await w.emails.confirm(before, await w.latestCode(email))).toBe("invalid");
      expect(await w.currentEmail()).toBe(before);
    });

    it("refuses an address another player uses", async () => {
      const w = await world();
      expect(await w.emails.request(w.takenEmail)).toBe("taken");
    });
  });
}
