import type { QueuedReport, ReportQueueRepository } from "@/application/report-queue";

/** Test double of the ReportQueueRepository port: one store, a session per admin or not. */
export function createInMemoryReportQueue() {
  const waiting: QueuedReport[] = [];
  return {
    add: (report: QueuedReport) => void waiting.push(report),
    session({ isAdmin }: { isAdmin: boolean }): ReportQueueRepository {
      return {
        async next(authorId) {
          if (!isAdmin) return "not_admin";
          const queue = waiting
            .filter((r) => !authorId || r.author.id === authorId)
            .sort((a, b) => b.players - a.players);
          return { left: queue.length, report: queue[0] ? structuredClone(queue[0]) : null };
        },
        async decide({ kind, id }, decision) {
          if (!isAdmin) return "not_admin";
          const index = waiting.findIndex((r) => r.kind === kind && r.id === id);
          if (index < 0) return "already_handled";
          const { author } = waiting[index]!;
          if (decision === "warn" || decision === "suspend") {
            if (author.isAdmin) return "not_sanctionable";
            if (decision === "suspend" && author.suspended) return "already_suspended";
            if (kind === "pseudo" && author.provisional) return "already_replaced";
            // One author for all their reports.
            for (const { author: same } of waiting.filter((r) => r.author.id === author.id)) {
              if (decision === "warn") same.warnings += 1;
              else Object.assign(same, { suspended: true, suspensions: same.suspensions + 1 });
              same.lastSanctionAt = new Date().toISOString();
            }
          }
          waiting.splice(index, 1);
          const renamed =
            decision === "dismiss"
              ? null
              : kind === "league"
                ? "Ligue 1000"
                : kind === "pseudo"
                  ? "Joueur_1000"
                  : null;
          return { line: crypto.randomUUID(), renamed };
        },
      };
    },
  };
}
