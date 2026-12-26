"use client";

import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { ReportQueue } from "@/components/admin/report-queue";
import type { ActionNotice } from "@/components/admin/undo-notice";
import { useUndoExpiry } from "@/components/admin/use-admin-action";
import type { ReportDecision } from "@/domain/report-queue";
import { reportError } from "@/lib/report-error";

import { decideReportAction, undoReportAction } from "./actions";
import type { QueueView } from "./card";

const text = messages.adminReports;

/** The queue as the admin goes through it: each decision brings the next report (#1925). */
export function ReportsQueue({
  initial,
  authorId,
  exit,
}: {
  initial: QueueView;
  authorId?: string;
  /** Where to go once nothing waits. */
  exit: { href: string; label: string };
}) {
  const [pending, start] = useTransition();
  const [queue, setQueue] = useState(initial);
  const [done, setDone] = useState(0);
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const { report } = queue;

  useUndoExpiry(notice, setNotice);

  const run = (work: () => Promise<{ notice: ActionNotice; queue?: QueueView }>) =>
    start(async () => {
      setNotice(null);
      try {
        const next = await work();
        setNotice(next.notice);
        if (next.queue) setQueue(next.queue);
      } catch (failure) {
        reportError(failure, "admin-reports");
        setNotice({ error: messages.adminList.failed });
      }
    });

  const decide = (decision: ReportDecision) => {
    if (!report) return;
    const { kind, id, reason, author } = report;
    run(async () => {
      const result = await decideReportAction({ kind, id }, decision, reason ?? "", authorId);
      if (!result.done) return { notice: errorOf(result.error), queue: result.queue };
      setDone((n) => n + 1);
      const { line, renamed } = result.done;
      return {
        notice: { message: text.done(kind, decision, author.pseudo, renamed), line },
        queue: result.queue,
      };
    });
  };

  const undo = (line: string) =>
    run(async () => {
      const { done: outcome, queue: next, error } = await undoReportAction(line, authorId);
      if (!outcome) return { notice: errorOf(error), queue: next };
      if (outcome !== "undone")
        return { notice: { error: messages.adminLog.undoOutcome[outcome] }, queue: next };
      setDone((n) => Math.max(0, n - 1));
      return { notice: { message: text.undone }, queue: next };
    });

  return (
    <ReportQueue
      done={done}
      left={queue.left}
      report={report}
      pending={pending}
      notice={notice}
      onDecide={decide}
      onUndo={undo}
      exit={exit}
    />
  );
}

const errorOf = (code: keyof typeof messages.errors | undefined): ActionNotice => ({
  error: code ? messages.errors[code] : messages.adminList.failed,
});
