import type { AdminLogRepository, UndoOutcome } from "./list-admin-actions";

/**
 * Undoes a line of the admin log (#1299). The database puts the value before back if nobody
 * changed it since, and writes the undo as a line of its own.
 */
export function undoAdminAction(ports: { log: AdminLogRepository }) {
  return {
    async execute(input: { id: string }): Promise<UndoOutcome> {
      const id = input.id.trim();
      if (!id) return "unknown";
      return ports.log.undo(id);
    },
  };
}
