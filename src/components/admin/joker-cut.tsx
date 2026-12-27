"use client";

import { useEffect, useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { GAME_DANGER_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { SECTION_TITLE } from "@/components/game/section-title";
import { chipSurface } from "@/components/ui/filter-chips";
import { JOKER_CUT_REASONS, type JokerCut, type JokerCutReason } from "@/domain/joker-cut";
import { cn } from "@/lib/utils";

const text = messages.leagueJokers.adminCut;

type Outcome = { error?: ErrorCode };

/** How long before asking again, when the database says its 10 seconds are not over. */
const RETRY_MS = 1000;

/**
 * « Couper partout » (#2378, boards/1310 `Joker`): a reason in one tap, then a few seconds to cancel
 * the stop, then what it did, with the way back. The state comes from the server (`cut`): the page
 * is read again after each action, and a page opened again finds the stop where it is.
 */
export function JokerCutPanel({
  name,
  leagues,
  cut,
  onCut,
  onCancel,
  onFinish,
  onRestore,
}: {
  /** The name on its card. */
  name: string;
  /** The open leagues that have it. */
  leagues: number;
  /** Its stop, waiting or in force; null while the joker is in play. */
  cut: JokerCut | null;
  onCut: (reason: JokerCutReason) => Promise<Outcome>;
  onCancel: (id: string) => Promise<Outcome>;
  /** The seconds are over: `done` once the stop is in force. */
  onFinish: (id: string) => Promise<Outcome & { done?: boolean }>;
  onRestore: () => Promise<Outcome>;
}) {
  const [reason, setReason] = useState<JokerCutReason | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  /** What the last tap undid. */
  const [undone, setUndone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const waiting = cut !== null && !cut.done ? cut : null;
  const waitingId = waiting?.id;
  const seconds = waiting?.seconds ?? 0;

  useEffect(() => {
    if (!waitingId) return;
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const finish = async () => {
      const result = await onFinish(waitingId);
      if (gone) return;
      if (result.error) setError(result.error);
      else if (!result.done) timer = setTimeout(finish, RETRY_MS);
    };
    timer = setTimeout(finish, seconds * 1000);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
    // The actions are new at each render of the page: the countdown follows the stop only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingId, seconds]);

  const run = (action: () => Promise<Outcome>, said: string | null = null) =>
    start(async () => {
      setError(null);
      setUndone(null);
      const result = await action();
      setError(result.error ?? null);
      if (result.error) return;
      setReason(null);
      setUndone(said);
    });
  const problem = error && (
    <p role="alert" className="text-sm font-semibold text-accent-text">
      {messages.errors[error]}
    </p>
  );

  if (cut) {
    return (
      <section
        aria-label={text.title}
        className={cn(
          "flex flex-col gap-3 rounded-card border bg-card p-4",
          cut.done ? "border-border" : "border-game-alert-text",
        )}
      >
        <div role="status" className="flex flex-col gap-1">
          <p className="font-bold">
            {cut.done ? text.done(name, cut.cards) : text.waiting(leagues)}
          </p>
          <p className="text-sm text-muted-foreground">
            {cut.done ? text.why(text.reason[cut.reason]) : text.willReturn(cut.cards)}
          </p>
        </div>
        {!cut.done && <CountdownBar key={cut.id} seconds={cut.seconds} />}
        {problem}
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            cut.done
              ? run(onRestore, text.restored(name))
              : run(() => onCancel(cut.id), text.cancelled(name))
          }
          className={GAME_OUTLINE_BUTTON}
        >
          {cut.done
            ? pending
              ? text.restoring
              : text.restore
            : pending
              ? text.cancelling
              : text.cancel}
        </button>
      </section>
    );
  }
  return (
    <section
      aria-labelledby="joker-cut"
      className="flex flex-col gap-3 rounded-card border border-border p-3.5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="joker-cut" className={SECTION_TITLE}>
          {text.title}
        </h2>
        <p className="text-sm text-muted-foreground">{text.help}</p>
      </div>
      <div role="group" aria-label={text.reasonLabel} className="flex flex-wrap gap-2">
        {JOKER_CUT_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={reason === r}
            disabled={pending}
            onClick={() => setReason(r)}
            className={chipSurface(reason === r)}
          >
            {text.reason[r]}
          </button>
        ))}
      </div>
      {undone && (
        <p role="status" className="text-sm font-semibold text-success-text">
          {undone}
        </p>
      )}
      {problem}
      <button
        type="button"
        disabled={pending || reason === null}
        onClick={() => reason && run(() => onCut(reason))}
        className={cn(reason === null ? GAME_OUTLINE_BUTTON : GAME_DANGER_BUTTON, "w-full")}
      >
        {pending ? text.cutting : reason === null ? text.pickReason : text.cut(name)}
      </button>
    </section>
  );
}

/** The seconds left to cancel, as a bar that empties; still for who asked for less motion. */
function CountdownBar({ seconds }: { seconds: number }) {
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setStarted(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
      <div
        className="h-full origin-left bg-game-action transition-transform ease-linear motion-reduce:transition-none"
        style={{ transitionDuration: `${seconds}s`, transform: `scaleX(${started ? 0 : 1})` }}
      />
    </div>
  );
}
