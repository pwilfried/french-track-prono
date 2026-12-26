"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { ReactionPicto } from "@/components/game/reaction-picto";
import type { ReportDecision, ReportKind } from "@/domain/report-queue";
import { isReaction } from "@/domain/reveal";
import { cn } from "@/lib/utils";

import { UndoNotice, type ActionNotice } from "./undo-notice";

const text = messages.adminReports;
/** The buttons of the next report land where the last tap was: a double tap must not reach them. */
const SETTLE_MS = 600;

/** One report, its texts already written. */
export type ReportCardData = {
  kind: ReportKind;
  id: string;
  /** « Message signalé par 2 joueurs ». */
  title: string;
  where: string;
  what: string;
  /** The code of a reaction, drawn beside its name. */
  reaction: string | null;
  author: { pseudo: string; href: string };
  history: string;
  /** The proposed one first. */
  decisions: ReportDecision[];
  /** The ready reason of a sanction; null when none is possible. */
  reason: string | null;
};

type Props = {
  done: number;
  /** The reports that wait, the one shown included. */
  left: number;
  report: ReportCardData | null;
  pending: boolean;
  notice: ActionNotice | null;
  onDecide: (decision: ReportDecision) => void;
  onUndo: (line: string) => void;
  /** Where to go once nothing waits. */
  exit: { href: string; label: string };
};

/**
 * The reports one after another (#1925, mock-up boards/1323): the progress, one report with what
 * is proposed, then « Annuler » in place of a confirmation.
 */
export function ReportQueue({ done, left, report, pending, notice, exit, ...on }: Props) {
  const total = done + left;
  return (
    <div className="flex flex-col gap-4">
      {total > 0 && (
        <div className="flex items-center gap-3">
          <div
            role="progressbar"
            aria-label={text.progressLabel}
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
            aria-valuetext={text.progress(done, total)}
            className="h-2 flex-1 overflow-hidden rounded-full bg-border"
          >
            <div
              className="h-full rounded-full bg-game-gold-stroke transition-[width] motion-reduce:transition-none"
              style={{ width: `${(done / total) * 100}%` }}
            />
          </div>
          <span aria-hidden="true" className="text-sm font-semibold tabular-nums">
            {text.progress(done, total)}
          </span>
        </div>
      )}
      {report ? (
        <ReportCard
          key={`${report.kind}-${report.id}`}
          report={report}
          pending={pending}
          onDecide={on.onDecide}
        />
      ) : (
        <section className="flex flex-col items-center gap-3 rounded-2xl bg-card px-4 py-6 text-center">
          <h2 className="font-game text-3xl leading-none font-black uppercase">
            {text.emptyTitle}
          </h2>
          <p className="text-sm text-muted-foreground">{text.empty}</p>
          <Link href={exit.href} className={GAME_ACTION_BUTTON}>
            {exit.label}
          </Link>
        </section>
      )}
      <UndoNotice notice={notice} pending={pending} onUndo={on.onUndo} />
    </div>
  );
}

function ReportCard({
  report,
  pending,
  onDecide,
}: {
  report: ReportCardData;
  pending: boolean;
  onDecide: Props["onDecide"];
}) {
  const [settled, setSettled] = useState(false);
  const [chosen, setChosen] = useState<ReportDecision | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);
  const { kind, author, decisions, reason, reaction } = report;
  // « Rien à reprocher » alone is not a proposal.
  const proposes = decisions.length > 1;

  return (
    <section aria-labelledby="report-title" className="flex flex-col gap-3 rounded-2xl bg-card p-4">
      <div className="flex flex-col gap-1">
        <h2 id="report-title" className="text-sm font-bold text-accent-text">
          {report.title}
        </h2>
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{report.where}</p>
      </div>
      <blockquote className="flex items-center gap-2 rounded-xl border border-border px-3.5 py-3 font-semibold">
        {reaction && isReaction(reaction) && (
          <ReactionPicto reaction={reaction} className="shrink-0" />
        )}
        <span className="min-w-0 [overflow-wrap:anywhere]">{report.what}</span>
      </blockquote>
      <div className="flex items-center justify-between gap-3">
        <p className="flex min-w-0 flex-col">
          {/* A reported pseudo is already written above. */}
          {kind !== "pseudo" && (
            <span className="font-bold [overflow-wrap:anywhere]">{author.pseudo}</span>
          )}
          <span className="text-sm text-muted-foreground">{report.history}</span>
        </p>
        <Link
          href={author.href}
          aria-label={text.fileOf(author.pseudo)}
          className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold underline"
        >
          {text.file}
        </Link>
      </div>
      <div className="flex flex-col gap-3">
        {proposes && (
          <p className="text-sm font-semibold text-muted-foreground">
            {kind === "pseudo" ? text.proposedPseudo : text.proposed}
          </p>
        )}
        {decisions.map((decision, i) => (
          <button
            key={decision}
            type="button"
            disabled={pending || !settled}
            onClick={() => {
              setChosen(decision);
              onDecide(decision);
            }}
            className={cn(
              proposes && i === 0 ? cn(GAME_ACTION_BUTTON, "text-base") : GAME_OUTLINE_BUTTON,
              "leading-tight",
            )}
          >
            {pending && chosen === decision
              ? text.pending
              : decision === "dismiss"
                ? text.dismiss
                : text.decide[kind][decision]}
          </button>
        ))}
      </div>
      {reason && <p className="text-sm text-muted-foreground">{text.recorded(reason)}</p>}
    </section>
  );
}
