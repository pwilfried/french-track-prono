import type { EmailChangeService } from "@/application/change-email";

/**
 * Test double of the EmailChangeService port, for one player. `taken` lists the addresses of
 * other players; `latestCode` reads the code "sent" to an address (the current one and the new
 * one each get theirs, #1278); `alerted` tells whether an address was told of the change.
 */
export function createInMemoryEmailChangeService(options: {
  email: string;
  taken?: string[];
}): EmailChangeService & {
  latestCode(email: string): Promise<string>;
  currentEmail(): string;
  alerted(email: string): boolean;
} {
  let current = options.email;
  let target = "";
  const taken = new Set(options.taken ?? []);
  const pending = new Map<string, string>();
  const alerts = new Set<string>();
  let counter = 0;
  const code = () => {
    counter += 1;
    return String(200000 + counter);
  };
  return {
    async request(newEmail) {
      if (taken.has(newEmail)) return "taken";
      pending.clear();
      target = newEmail;
      pending.set(current, code());
      pending.set(newEmail, code());
      return "sent";
    },
    async confirm(sentTo, typed) {
      if (!pending.has(sentTo) || pending.get(sentTo) !== typed) return "invalid";
      pending.delete(sentTo);
      if (pending.size > 0) return "waiting";
      alerts.add(current);
      current = target;
      return "changed";
    },
    async latestCode(email) {
      const sent = pending.get(email);
      if (!sent) throw new Error(`no code was sent to ${email}`);
      return sent;
    },
    currentEmail: () => current,
    alerted: (email) => alerts.has(email),
  };
}
