import { isPseudoReportReason, type PseudoReportReason } from "@/domain/pseudo-report";

import { UseCaseError } from "./errors";

/**
 * Port: the pseudos a player reports (#2388). Real adapter = Supabase, fake = in memory. A player
 * is named by the pseudo: the rankings give no id to the browser.
 */
export interface PseudoReportRepository {
  /** The pseudos the signed-in player reported and that their player still has. */
  listMine(): Promise<string[]>;
  /** Once per pseudo: twice changes nothing. `unknown`: no other player has this pseudo. */
  report(pseudo: string, reason: PseudoReportReason): Promise<"done" | "unknown" | "too_many">;
}

type Ports = { reports: PseudoReportRepository };

export function listMyPseudoReports(ports: Ports) {
  return { execute: () => ports.reports.listMine() };
}

/** Reports a pseudo to the team, which decides alone; 20 reports a day at most (#913). */
export function reportPseudo(ports: Ports) {
  return {
    async execute(input: { pseudo: string; reason: string }): Promise<void> {
      if (!isPseudoReportReason(input.reason)) throw new UseCaseError("REPORT_REASON_INVALID");
      const outcome = await ports.reports.report(input.pseudo, input.reason);
      if (outcome === "unknown") throw new UseCaseError("PSEUDO_UNKNOWN");
      if (outcome === "too_many") throw new UseCaseError("REPORT_LIMIT");
    },
  };
}
