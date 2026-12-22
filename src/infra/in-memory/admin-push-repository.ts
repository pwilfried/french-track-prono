import type { AdminPushRepository } from "@/application/admin-push";
import { PUSH_DAILY_LIMIT, PUSH_DELAY_SECONDS, type PushHistoryEntry } from "@/domain/admin-push";

/**
 * Test double of the AdminPushRepository port: a send waits PUSH_DELAY_SECONDS, can be cancelled
 * or sent at once until then, and one free send a day is allowed (a test is free). `audience`
 * answers the counts given to the store.
 */
export function createInMemoryAdminPushStore(
  world: { now?: () => Date; audience?: { reached: number; muted: number } } = {},
): { as(options?: { admin?: boolean }): AdminPushRepository } {
  const now = world.now ?? (() => new Date());
  type Stored = PushHistoryEntry & { createdAt: number };
  const sends: Stored[] = [];
  const toEntry = (stored: Stored): PushHistoryEntry => ({
    id: stored.id,
    title: stored.title,
    message: stored.message,
    target: stored.target,
    test: stored.test,
    sendAt: stored.sendAt,
    cancelled: stored.cancelled,
    received: stored.received,
    failed: stored.failed,
  });
  const day = (at: number) => new Date(at).toISOString().slice(0, 10);

  const as = (options: { admin?: boolean } = {}): AdminPushRepository => {
    const deny = !options.admin;
    const pending = (id: string) =>
      sends.find((s) => s.id === id && !s.cancelled && Date.parse(s.sendAt) > now().getTime());
    return {
      async state() {
        if (deny) return "not_admin";
        const used = sends.filter(
          (s) => !s.test && !s.cancelled && day(s.createdAt) === day(now().getTime()),
        ).length;
        return { remaining: Math.max(PUSH_DAILY_LIMIT - used, 0), lastAnnouncement: null };
      },
      async targets() {
        return deny ? "not_admin" : { leagues: [], competitions: [] };
      },
      async audience() {
        return deny ? "not_admin" : (world.audience ?? { reached: 0, muted: 0 });
      },
      async schedule(input, test) {
        if (deny) return "not_admin";
        const usedToday = sends.some(
          (s) => !s.test && !s.cancelled && day(s.createdAt) === day(now().getTime()),
        );
        if (!test && usedToday) return "limit_reached";
        const at = now().getTime();
        const id = `push-${sends.length + 1}`;
        sends.push({
          id,
          title: input.title,
          message: input.message,
          target: input.target.kind,
          test,
          sendAt: new Date(at + (test ? 0 : PUSH_DELAY_SECONDS * 1000)).toISOString(),
          cancelled: false,
          received: 0,
          failed: 0,
          createdAt: at,
        });
        return id;
      },
      async cancel(id) {
        if (deny) return "not_admin";
        const send = pending(id);
        if (send) send.cancelled = true;
        return Boolean(send);
      },
      async sendNow(id) {
        if (deny) return "not_admin";
        const send = pending(id);
        if (send) send.sendAt = now().toISOString();
        return Boolean(send);
      },
      async history(limit) {
        if (deny) return "not_admin";
        return [...sends]
          .reverse()
          .slice(0, limit)
          .map((stored) => toEntry(stored));
      },
    };
  };
  return { as };
}
