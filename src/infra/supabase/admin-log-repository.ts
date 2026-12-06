import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  AdminAction,
  AdminActionKind,
  AdminLogRepository,
  UndoOutcome,
} from "@/application/list-admin-actions";
import { kindsOf, type AdminLogValues } from "@/domain/admin-log";
import type { EventGender } from "@/domain/event";

type Row = {
  id: string;
  at: string;
  action: AdminActionKind;
  payload: unknown;
  before: AdminLogValues | null;
  after: AdminLogValues | null;
  reason: string | null;
  reversible: boolean;
  undoes: string | null;
  admin: { id: string; pseudo: string } | null;
  event: { id: string; slug: string; discipline: string; gender: EventGender } | null;
};

/** What `admin_undo_action` raises, as outcomes (an id that is not a uuid: no such line). */
const UNDO_OUTCOMES: Record<string, UndoOutcome> = {
  "42501": "not_admin",
  P0002: "unknown",
  "22P02": "unknown",
  FT068: "not_reversible",
  FT069: "already_undone",
  FT070: "changed",
};

/** The client must carry the admin's session: row level security hides the log from players. */
export function createSupabaseAdminLogRepository(client: SupabaseClient): AdminLogRepository {
  const fail = (): never => {
    throw new UseCaseError("ADMIN_LOG_UNAVAILABLE");
  };
  return {
    async list(filter, limit) {
      let query = client
        .from("admin_actions")
        .select(
          "id, at, action, payload, before, after, reason, reversible, undoes, admin:profiles(id, pseudo), event:events(id, slug, discipline, gender)",
        )
        .order("at", { ascending: false })
        .limit(limit);
      if (filter.adminId) query = query.eq("admin_id", filter.adminId);
      if (filter.category) query = query.in("action", kindsOf(filter.category));
      if (filter.since) query = query.gte("at", filter.since);
      const { data, error } = await query.returns<Row[]>();
      if (error) fail();
      const rows = data!;
      // The lines that undid one of these, wherever they are in the log.
      const undoneBy = new Map<string, string>();
      const reversible = rows.filter((row) => row.reversible).map((row) => row.id);
      if (reversible.length > 0) {
        const undos = await client
          .from("admin_actions")
          .select("id, undoes")
          .in("undoes", reversible)
          .returns<{ id: string; undoes: string }[]>();
        if (undos.error) fail();
        for (const undo of undos.data!) undoneBy.set(undo.undoes, undo.id);
      }
      return rows.map(
        (row): AdminAction => ({
          id: row.id,
          at: new Date(row.at).toISOString(),
          kind: row.action,
          admin: row.admin,
          event: row.event,
          size: Array.isArray(row.payload) ? row.payload.length : 0,
          before: row.before,
          after: row.after,
          reason: row.reason,
          reversible: row.reversible,
          undoes: row.undoes,
          undoneBy: undoneBy.get(row.id) ?? null,
        }),
      );
    },

    async undo(id) {
      const { error } = await client.rpc("admin_undo_action", { p_id: id });
      if (!error) return "undone";
      return UNDO_OUTCOMES[error.code] ?? fail();
    },
  };
}
