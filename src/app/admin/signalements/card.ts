import type { QueuedReport, ReportQueue } from "@/application/report-queue";
import type { ReportCardData } from "@/components/admin/report-queue";
import { reportDecisions } from "@/domain/report-queue";

import { moderationHref } from "../joueurs/list-state";
import { messages } from "../../messages.fr";
import { dayLabel, momentLabel } from "../joueurs/rows";
import { reportedWhat } from "./reported-what";

const text = messages.adminReports;

/** What is reported, and where. `at`: when it was last reported. */
function reported(report: QueuedReport, at: string) {
  switch (report.kind) {
    case "league":
      return { what: `« ${report.league} »`, where: text.inLeagues(at) };
    case "pseudo":
      return {
        what: report.author.pseudo,
        where: text.forReason(messages.playerCard.report.reasons[report.code], at),
      };
    default:
      return {
        what: reportedWhat(report),
        where: text.inFeed(report.league, messages.leagues.feed.label[report.moment], at),
      };
  }
}

/** The history of the author, in one line. */
function historyOf({ author, kind }: QueuedReport): string {
  const words = text.history;
  if (author.isAdmin) return words.admin;
  return [
    author.lastSanctionAt
      ? words.sanctioned(author.warnings, author.suspensions, dayLabel(author.lastSanctionAt))
      : words.clean(dayLabel(author.joinedAt)),
    author.suspended && words.suspended,
    kind === "pseudo" && author.provisional && words.provisional,
  ]
    .filter(Boolean)
    .join(" ");
}

/** A report ready to show, its dates already written: the server and the browser say the same. */
export function reportCard(report: QueuedReport, now: Date): ReportCardData {
  const { kind, id, author } = report;
  const decisions = reportDecisions(kind, author);
  const sanctions = decisions.some((d) => d === "warn" || d === "suspend");
  return {
    kind,
    id,
    title: text.kind[kind](report.players),
    ...reported(report, momentLabel(report.lastAt, now)),
    reaction: kind === "emoji" ? report.code : null,
    author: { pseudo: author.pseudo, href: moderationHref(author.id) },
    history: historyOf(report),
    decisions,
    reason: !sanctions
      ? null
      : report.kind === "pseudo"
        ? text.pseudoReason[report.code]
        : text.reason[report.kind],
  };
}

export const queueView = ({ left, report }: ReportQueue) => ({
  left,
  report: report && reportCard(report, new Date()),
});
export type QueueView = ReturnType<typeof queueView>;
