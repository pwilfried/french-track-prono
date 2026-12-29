import type { AdminActionKind, AdminLogCategory, AdminLogValues } from "@/domain/admin-log";
import type { EventGender } from "@/domain/event";

export type { AdminActionKind } from "@/domain/admin-log";

/** Two athletes merged into one (#3032): who disappeared, into whom. */
export type LoggedMerge = {
  name: string;
  into: string;
  /** Null on a line older than #3032, like `lost`. */
  intoCountry: string | null;
  /** The file that disappeared, to create it again: a merge cannot be undone. */
  lost: {
    countryCode: string;
    gender: EventGender;
    /** YYYY-MM-DD. */
    birthDate: string | null;
    managerPrice: number | null;
    wikidataId: string | null;
    worldAthleticsId: string | null;
    /** The main one first. */
    disciplines: string[];
    records: {
      discipline: string;
      kind: "pr" | "sb";
      surface: "outdoor" | "indoor";
      mark: string;
    }[];
  } | null;
};

/** One line of the admin log. */
export type AdminAction = {
  id: string;
  /** ISO 8601, UTC. */
  at: string;
  kind: AdminActionKind;
  /** Null once the admin deleted their account. */
  admin: { id: string; pseudo: string } | null;
  /** Null for an action on no event, or once the event is deleted. */
  event: { id: string; slug: string; discipline: string; gender: EventGender } | null;
  /** How many lines were written (athletes, podium lines or players). */
  size: number;
  /** The values before and after, when the action keeps them (#1299). */
  before: AdminLogValues | null;
  after: AdminLogValues | null;
  reason: string | null;
  reversible: boolean;
  /** The line this one undoes. */
  undoes: string | null;
  /** The line that undid this one. */
  undoneBy: string | null;
  /** Only on the line of a merge of athletes. */
  merged: LoggedMerge | null;
};

export type AdminLogFilter = { adminId?: string; category?: AdminLogCategory; since?: string };

/** Why a line was not undone: not an admin, no such line, not reversible, undone, changed since. */
export type UndoOutcome =
  "undone" | "not_admin" | "unknown" | "not_reversible" | "already_undone" | "changed";

/** Port: the admin log. Real adapter = Supabase (the admin's own session), fake = in memory. */
export interface AdminLogRepository {
  /** The latest lines matching the filter, newest first; empty for a player who is not admin. */
  list(filter: AdminLogFilter, limit: number): Promise<AdminAction[]>;
  /** Undoes a reversible line once; the undo is a line of its own. */
  undo(id: string): Promise<UndoOutcome>;
}

/** How many lines the log page shows. */
export const ADMIN_LOG_SIZE = 50;

/** The admin log page: the latest actions matching the filter, and the admins seen lately. */
export function listAdminActions(ports: { log: AdminLogRepository }) {
  return {
    async execute(input: { filter: AdminLogFilter }) {
      const [actions, recent] = await Promise.all([
        ports.log.list(input.filter, ADMIN_LOG_SIZE),
        ports.log.list({}, 200),
      ]);
      const admins = new Map<string, NonNullable<AdminAction["admin"]>>();
      for (const action of recent) if (action.admin) admins.set(action.admin.id, action.admin);
      return {
        actions,
        admins: [...admins.values()].sort((a, b) => a.pseudo.localeCompare(b.pseudo)),
      };
    },
  };
}
