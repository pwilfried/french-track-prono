import type { SupabaseClient } from "@supabase/supabase-js";

import type { AdminPushRepository, PushOpenRepository } from "@/application/admin-push";
import { UseCaseError } from "@/application/errors";
import type { PushHistoryEntry, PushTarget } from "@/domain/admin-push";

const targetArgs = (target: PushTarget) => ({
  p_target: target.kind,
  p_target_id: target.kind === "all" ? null : target.id,
});

type HistoryRow = {
  id: string;
  title: string;
  message: string;
  target: PushTarget["kind"];
  test: boolean;
  send_at: string;
  cancelled: boolean;
  received: number;
  failed: number;
  opened: number;
};

/** The free pushes of the admin: the admin_ functions check the admin, the limit and the delay. */
export function createSupabaseAdminPushRepository(client: SupabaseClient): AdminPushRepository {
  const call = async (rpc: string, args: Record<string, unknown> = {}) => {
    const { data, error } = await client.rpc(rpc, args);
    if (error) {
      if (error.code === "42501") return "not_admin" as const;
      if (error.code === "22023") throw new UseCaseError("PUSH_INVALID");
      if (error.code === "53400") return "limit_reached" as const;
      throw new UseCaseError("PUSH_UNAVAILABLE");
    }
    return { data };
  };

  return {
    async state() {
      const result = await call("admin_push_state");
      if (result === "not_admin" || result === "limit_reached") return "not_admin";
      const [row] = (result.data ?? []) as {
        remaining: number;
        last_title: string | null;
        last_message: string | null;
        last_link: string | null;
      }[];
      if (!row) throw new UseCaseError("PUSH_UNAVAILABLE");
      return {
        remaining: row.remaining,
        lastAnnouncement: row.last_title
          ? { title: row.last_title, message: row.last_message ?? "", link: row.last_link ?? "/communaute" }
          : null,
      };
    },

    async targets() {
      const result = await call("admin_push_targets");
      if (typeof result === "string") return "not_admin";
      const rows = (result.data ?? []) as { kind: string; id: string; name: string }[];
      const pick = (kind: string) =>
        rows.filter((r) => r.kind === kind).map(({ id, name }) => ({ id, name }));
      return { leagues: pick("league"), competitions: pick("competition") };
    },

    async audience(target) {
      const result = await call("admin_push_audience", targetArgs(target));
      if (result === "not_admin" || result === "limit_reached") return "not_admin";
      const [row] = (result.data ?? []) as { reached: number; muted: number }[];
      return { reached: row?.reached ?? 0, muted: row?.muted ?? 0 };
    },

    async schedule(input, test) {
      const result = await call("admin_schedule_push", {
        p_title: input.title,
        p_message: input.message,
        p_link: input.link,
        ...targetArgs(input.target),
        p_test: test,
      });
      if (typeof result === "string") return result;
      return result.data as string;
    },

    async cancel(id) {
      const result = await call("admin_cancel_push", { p_id: id });
      if (typeof result === "string") return "not_admin";
      return result.data === true;
    },

    async sendNow(id) {
      const result = await call("admin_send_push_now", { p_id: id });
      if (typeof result === "string") return "not_admin";
      return result.data === true;
    },

    async history(limit) {
      const result = await call("admin_pushes_history", { p_limit: limit });
      if (typeof result === "string") return "not_admin";
      return ((result.data ?? []) as HistoryRow[]).map(
        (row): PushHistoryEntry => ({
          id: row.id,
          title: row.title,
          message: row.message,
          target: row.target,
          test: row.test,
          sendAt: new Date(row.send_at).toISOString(),
          cancelled: row.cancelled,
          received: row.received,
          failed: row.failed,
          opened: row.opened,
        }),
      );
    },
  };
}

/** The openings reported by the devices: the client must be the public one, without a session. */
export function createSupabasePushOpenRepository(client: SupabaseClient): PushOpenRepository {
  return {
    async record(token) {
      const { error } = await client.rpc("record_push_open", { p_token: token });
      if (error) throw new UseCaseError("PUSH_UNAVAILABLE");
    },
  };
}
