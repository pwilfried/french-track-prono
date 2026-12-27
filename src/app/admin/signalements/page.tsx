import { UseCaseError } from "@/application/errors";
import { getNextReport, type ReportQueue } from "@/application/report-queue";
import { ErrorNotice } from "@/components/error-notice";
import { createSupabaseReportQueueRepository } from "@/infra";

import { moderationHref } from "../joueurs/list-state";
import { messages } from "../../messages.fr";
import { AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { queueView } from "./card";
import { reportsHref } from "./href";
import { ReportsQueue } from "./reports-queue";

const text = messages.adminReports;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Back-office « Signalements » (#1925, mock-up boards/1323): one report at a time and what to
 * decide. `?joueur=`: only what waits on this player, from their file.
 */
export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ joueur?: string | string[] }>;
}) {
  const { client } = await adminOnly();
  const { joueur } = await searchParams;
  const authorId = typeof joueur === "string" && UUID.test(joueur) ? joueur : undefined;
  const back = authorId
    ? { href: moderationHref(authorId), label: text.backToFile }
    : { href: "/admin/joueurs", label: text.back };

  let queue: ReportQueue | null;
  try {
    queue = await getNextReport({
      reports: createSupabaseReportQueueRepository(client),
    }).execute({ authorId });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    queue = null;
  }
  return (
    <AdminShell title={text.title} back={back} section="players">
      {queue ? (
        <ReportsQueue
          initial={queueView(queue)}
          authorId={authorId}
          exit={{ href: back.href, label: authorId ? text.toFile : text.toPlayers }}
        />
      ) : (
        <ErrorNotice
          retryHref={reportsHref(authorId)}
          message={messages.errors.REPORTS_UNAVAILABLE}
        />
      )}
    </AdminShell>
  );
}
