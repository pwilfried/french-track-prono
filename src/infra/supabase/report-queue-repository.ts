import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { QueuedReport, ReportQueueRepository } from "@/application/report-queue";

/** What admin_next_report gives. */
type QueueRow = {
  left: number;
  report: {
    kind: QueuedReport["kind"];
    id: string;
    code: string | null;
    league: string | null;
    moment: string | null;
    players: number;
    last_at: string;
    author: {
      id: string;
      pseudo: string;
      is_admin: boolean;
      joined_at: string;
      suspended: boolean;
      provisional: boolean;
      warnings: number;
      suspensions: number;
      last_sanction_at: string | null;
    };
  } | null;
};

const iso = (at: string) => new Date(at).toISOString();

const reportOf = ({ last_at, author, ...report }: NonNullable<QueueRow["report"]>) => {
  const { is_admin, joined_at, last_sanction_at, ...rest } = author;
  return {
    ...report,
    lastAt: iso(last_at),
    author: {
      ...rest,
      isAdmin: is_admin,
      joinedAt: iso(joined_at),
      lastSanctionAt: last_sanction_at && iso(last_sanction_at),
    },
  } as QueuedReport;
};

const REFUSALS = {
  "42501": "not_admin",
  FT134: "already_handled",
  FT130: "already_suspended",
  FT133: "already_replaced",
  P0002: "not_sanctionable",
} as const;

const fail = (): never => {
  throw new UseCaseError("REPORTS_UNAVAILABLE");
};

/** The client must carry the admin's session: the database functions check the admin. */
export function createSupabaseReportQueueRepository(client: SupabaseClient): ReportQueueRepository {
  return {
    async next(authorId) {
      const { data, error } = await client.rpc("admin_next_report", {
        p_author: authorId ?? null,
      });
      if (error) return error.code === "42501" ? "not_admin" : fail();
      const { left, report } = data as QueueRow;
      return { left, report: report && reportOf(report) };
    },

    async decide({ kind, id }, decision, reason) {
      const { data, error } = await client.rpc("admin_decide_report", {
        p_kind: kind,
        p_target: id,
        p_decision: decision,
        p_reason: reason,
      });
      if (!error) return data as { line: string; renamed: string | null };
      return REFUSALS[error.code as keyof typeof REFUSALS] ?? fail();
    },
  };
}
