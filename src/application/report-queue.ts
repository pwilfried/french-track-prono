import type { MomentKind } from "@/domain/league-moments";
import { sanctionReason } from "@/domain/player-suspension";
import type { PseudoReportReason } from "@/domain/pseudo-report";
import type { ReportAuthor, ReportDecision, ReportKind } from "@/domain/report-queue";

import { UseCaseError } from "./errors";

/** One thing the players reported, that waits for the admin. */
export type QueuedReport = (
  | { kind: "league"; league: string }
  /** `code`: the reaction or the preset message; `moment`: what it answers. */
  | { kind: "emoji" | "message"; code: string; league: string; moment: MomentKind }
  /** `code`: the reason given most often. */
  | { kind: "pseudo"; code: PseudoReportReason }
) & {
  /** The league, the reaction, or the player whose pseudo it is. */
  id: string;
  /** How many players reported it: never which ones. */
  players: number;
  /** ISO 8601. */
  lastAt: string;
  author: ReportAuthor & {
    id: string;
    pseudo: string;
    /** ISO 8601. */
    joinedAt: string;
    /** ISO 8601; null: never sanctioned. */
    lastSanctionAt: string | null;
  };
};

/** The first report of the queue, null when nothing waits; `left` counts it. */
export type ReportQueue = { left: number; report: QueuedReport | null };

/** `line`: the line of the Historique that undoes it; `renamed`: the neutral name given, if any. */
export type DecidedReport = { line: string; renamed: string | null };

/**
 * Port: the queue of the reports (#1925). Real adapter = Supabase (the database checks the admin,
 * and does the change, the sanction and the log at once), fake = in memory.
 */
export interface ReportQueueRepository {
  /** The most reported first, then the oldest. `authorId`: only what waits on this player. */
  next(authorId?: string): Promise<ReportQueue | "not_admin">;
  /** Once per report. `reason`: what the author reads with their sanction. */
  decide(
    report: Pick<QueuedReport, "kind" | "id">,
    decision: ReportDecision,
    reason: string | null,
  ): Promise<
    | DecidedReport
    | "not_admin"
    | "already_handled"
    | "already_suspended"
    | "already_replaced"
    /** An admin, never sanctioned. */
    | "not_sanctionable"
  >;
}

type Ports = { reports: ReportQueueRepository };

export function getNextReport(ports: Ports) {
  return {
    async execute(input: { authorId?: string } = {}): Promise<ReportQueue> {
      const queue = await ports.reports.next(input.authorId);
      if (queue === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return queue;
    },
  };
}

const REFUSED = {
  not_admin: "NOT_ADMIN",
  already_handled: "REPORT_ALREADY_HANDLED",
  already_suspended: "PLAYER_ALREADY_SUSPENDED",
  already_replaced: "PSEUDO_ALREADY_REPLACED",
  not_sanctionable: "PLAYER_UNKNOWN",
} as const;

/** Handles one report. A sanction needs a reason: its author reads it, the Historique keeps it. */
export function decideReport(ports: Ports) {
  return {
    async execute(input: {
      kind: ReportKind;
      id: string;
      decision: ReportDecision;
      reason: string;
    }): Promise<DecidedReport> {
      const { kind, id, decision } = input;
      const sanctions = decision === "warn" || decision === "suspend";
      const reason = sanctions ? sanctionReason(input.reason) : null;
      if (sanctions && reason === null) throw new UseCaseError("SANCTION_REASON_INVALID");
      const outcome = await ports.reports.decide({ kind, id }, decision, reason);
      if (typeof outcome === "string") throw new UseCaseError(REFUSED[outcome]);
      return outcome;
    },
  };
}
