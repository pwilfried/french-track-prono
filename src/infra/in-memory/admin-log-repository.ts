import type { AdminAction, AdminLogRepository } from "@/application/list-admin-actions";
import { canUndo, categoryOf } from "@/domain/admin-log";

/**
 * Test double of the AdminLogRepository port: players read nothing, admins read every line. The
 * test records lines as the database would when an RPC succeeds. An undo swaps the values before
 * and after in a line of its own; the fake keeps no setting, so it never finds one changed since.
 */
export function createInMemoryAdminLogStore() {
  const lines: AdminAction[] = [];
  let clock = 0;
  return {
    record(line: AdminAction) {
      lines.push(line);
    },
    session(options: {
      isAdmin: boolean;
      admin?: { id: string; pseudo: string };
    }): AdminLogRepository {
      return {
        async list(filter, limit) {
          if (!options.isAdmin) return [];
          return lines
            .filter((l) => !filter.adminId || l.admin?.id === filter.adminId)
            .filter((l) => !filter.category || categoryOf(l.kind) === filter.category)
            .filter((l) => !filter.since || l.at >= filter.since)
            .sort((a, b) => b.at.localeCompare(a.at))
            .slice(0, limit)
            .map((l) => ({ ...l, undoneBy: lines.find((u) => u.undoes === l.id)?.id ?? null }));
        },
        async undo(id) {
          if (!options.isAdmin) return "not_admin";
          const line = lines.find((l) => l.id === id);
          if (!line) return "unknown";
          const undoneBy = lines.find((u) => u.undoes === id)?.id ?? null;
          if (undoneBy) return "already_undone";
          if (!canUndo({ ...line, undoneBy }) || !line.before || !line.after) {
            return "not_reversible";
          }
          const last = lines.reduce((max, l) => (l.at > max ? l.at : max), line.at);
          lines.push({
            ...line,
            id: crypto.randomUUID(),
            at: new Date(Date.parse(last) + ++clock).toISOString(),
            admin: options.admin ?? null,
            before: line.after,
            after: line.before,
            reason: null,
            undoes: id,
            undoneBy: null,
          });
          return "undone";
        },
      };
    },
  };
}
