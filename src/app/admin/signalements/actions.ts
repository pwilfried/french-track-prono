"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { UndoOutcome } from "@/application/list-admin-actions";
import { decideReport, getNextReport, type DecidedReport } from "@/application/report-queue";
import { undoAdminAction } from "@/application/undo-admin-action";
import type { ReportDecision, ReportKind } from "@/domain/report-queue";
import { createSupabaseAdminLogRepository, createSupabaseReportQueueRepository } from "@/infra";

import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";
import { queueView, type QueueView } from "./card";

/** What the work gave, and the report that comes next; `error`: why one of the two failed. */
export type QueueResult<T> = { done?: T; queue?: QueueView; error?: ErrorCode };

/** Runs one action on the queue, then reads it again, even once refused: it may have moved. */
async function step<T>(
  authorId: string | undefined,
  work: (client: Awaited<ReturnType<typeof adminOnly>>["client"]) => Promise<T>,
): Promise<QueueResult<T>> {
  const { client } = await adminOnly();
  const result: QueueResult<T> = {};
  const attempt = async (run: () => Promise<void>) => {
    try {
      await run();
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
      result.error ??= error.code;
    }
  };
  await attempt(async () => {
    result.done = await work(client);
    // The menu counts them; the pseudos show in the cached rankings (#824).
    revalidatePath("/admin", "layout");
    publicDataChanged("player");
  });
  await attempt(async () => {
    const reports = createSupabaseReportQueueRepository(client);
    result.queue = queueView(await getNextReport({ reports }).execute({ authorId }));
  });
  return result;
}

/** One tap: what is reported changes, its author is sanctioned, the next report comes. */
export async function decideReportAction(
  report: { kind: ReportKind; id: string },
  decision: ReportDecision,
  reason: string,
  authorId?: string,
): Promise<QueueResult<DecidedReport>> {
  return step(authorId, (client) =>
    decideReport({ reports: createSupabaseReportQueueRepository(client) }).execute({
      kind: report.kind,
      id: report.id,
      decision,
      reason,
    }),
  );
}

/** « Annuler », as from the Historique: all of it, and the report waits again. */
export async function undoReportAction(
  line: string,
  authorId?: string,
): Promise<QueueResult<UndoOutcome>> {
  return step(authorId, (client) =>
    undoAdminAction({ log: createSupabaseAdminLogRepository(client) }).execute({ id: line }),
  );
}
