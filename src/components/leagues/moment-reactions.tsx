"use client";

import { useOptimistic, useState, useTransition } from "react";

import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { ReactionPicto } from "@/components/game/reaction-picto";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import {
  PRESET_MESSAGES,
  withMomentReaction,
  type MomentReactions as Reactions,
  type PresetMessage,
} from "@/domain/moment-reactions";
import type { Reaction } from "@/domain/reveal";
import { useSuspended } from "@/components/sanctions/suspension";
import { noticeNewVersion } from "@/lib/new-version";

const text = messages.leagues.feed.reactions;
const names = messages.reactions;

type Result = { error?: ErrorCode };

/** What the reactions of a moment do; the page passes its server actions (#672). */
export type MomentReactionActions = {
  react(leagueId: string, momentKey: string, reaction: Reaction, on: boolean): Promise<Result>;
  send(leagueId: string, momentKey: string, message: PresetMessage): Promise<Result>;
  report(leagueId: string, reactionId: string): Promise<Result>;
};

/**
 * Under a moment of the feed (#672): the six reactions of the stand (#1728) on two rows of three,
 * each drawn with its count and its word (tap to react, tap mine again to remove it), « Message » opening the
 * preset messages, then the messages sent with the pseudo and bib of who sent them, each with
 * « Signaler ». No free text (non-goal 6).
 */
export function MomentReactions({
  leagueId,
  momentKey,
  reactions,
  actions,
}: {
  leagueId: string;
  momentKey: string;
  reactions: Reactions;
  actions: MomentReactionActions;
}) {
  const [pending, start] = useTransition();
  // A suspended player may only take their own reaction back.
  const suspended = useSuspended();
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ error?: ErrorCode; sent?: boolean }>({});

  // A reaction shows at once (#1857) and goes back when the action ends with an error; the buttons
  // wait while sending, so a second tap cannot send twice. Messages and reports wait for the server.
  const [counts, tap] = useOptimistic(
    reactions.counts,
    (current, change: { code: string; on: boolean }) =>
      withMomentReaction(current, change.code, change.on),
  );

  const run = (
    work: () => Promise<Result>,
    sent = false,
    optimistic?: { code: string; on: boolean },
  ) =>
    start(async () => {
      setFeedback({});
      if (optimistic) tap(optimistic);
      let result: Result;
      try {
        result = await work();
      } catch (error) {
        noticeNewVersion(error);
        result = { error: "REACTION_UNAVAILABLE" };
      }
      setFeedback(result.error ? { error: result.error } : { sent });
    });

  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label={text.group} className="flex flex-col gap-1.5">
        <div className="grid grid-cols-3 gap-1.5">
          {counts.map(({ code, count, mine }) => (
            <button
              key={code}
              type="button"
              disabled={pending || (suspended && !mine)}
              aria-pressed={mine}
              aria-label={names.label(names.names[code], count)}
              onClick={() =>
                run(() => actions.react(leagueId, momentKey, code, !mine), false, {
                  code,
                  on: !mine,
                })
              }
              className={`flex min-h-[64px] min-w-11 flex-col items-center justify-center gap-0.5 rounded-2xl px-0.5 py-1.5 disabled:opacity-60 ${
                mine
                  ? "bg-game-pick text-game-tab-ink"
                  : "border border-game-edge bg-game-tile text-game-ink"
              }`}
            >
              <span aria-hidden="true" className="flex items-center gap-1">
                <ReactionPicto reaction={code} size={22} />
                {count > 0 && (
                  <span className="font-game text-[15px] font-black tabular-nums">{count}</span>
                )}
              </span>
              <span
                aria-hidden="true"
                className={`text-center text-xs leading-tight ${mine ? "font-extrabold" : "font-semibold"}`}
              >
                {names.words[code]}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={pending || suspended}
          aria-label={text.messageLabel}
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center justify-center gap-1 self-start rounded-2xl border border-border bg-background px-2.5 text-sm font-bold disabled:opacity-60"
        >
          {text.message}
        </button>
      </div>

      <p role="status" className="text-sm font-semibold empty:hidden">
        {pending ? text.pending : feedback.sent ? text.sent : ""}
      </p>
      {feedback.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[feedback.error]}
        </p>
      )}

      {reactions.messages.length > 0 && (
        <ul aria-label={text.list} className="flex flex-col gap-1.5">
          {reactions.messages.map((m) => (
            <li
              key={m.id}
              className="flex min-w-0 items-center gap-2 rounded-xl border border-border bg-background px-2.5 py-1.5 text-sm"
            >
              {m.outfit && <Bib number={String(m.outfit.number)} band={m.outfit.color} size="sm" />}
              <span className="min-w-0 flex-1 break-words">
                <span className="font-bold">{m.pseudo}</span> : {text.messages[m.code]}
              </span>
              {!m.mine &&
                (m.reported ? (
                  <span className="shrink-0 text-xs font-semibold text-muted-foreground">
                    {text.reported}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={pending || suspended}
                    aria-label={text.reportLabel(m.pseudo)}
                    onClick={() => run(() => actions.report(leagueId, m.id))}
                    className="inline-flex min-h-11 shrink-0 items-center px-1 text-xs font-bold text-muted-foreground underline disabled:opacity-60"
                  >
                    {text.report}
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}

      <PresetMessageSheet
        open={open}
        onClose={() => setOpen(false)}
        current={reactions.myMessage}
        pending={pending}
        onSend={(message) => {
          setOpen(false);
          run(() => actions.send(leagueId, momentKey, message), true);
        }}
      />
    </div>
  );
}

/** The sheet of preset messages (#672): one tap sends it; mine is marked. */
export function PresetMessageSheet({
  open,
  onClose,
  current,
  pending,
  onSend,
}: {
  open: boolean;
  onClose: () => void;
  current: PresetMessage | null;
  pending: boolean;
  onSend: (message: PresetMessage) => void;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={text.sheetTitle}
      header={<p className="text-sm text-muted-foreground">{text.sheetHint}</p>}
    >
      <ul className="flex flex-col gap-2">
        {PRESET_MESSAGES.map((message) => (
          <li key={message}>
            <button
              type="button"
              disabled={pending}
              aria-pressed={current === message}
              onClick={() => onSend(message)}
              className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border px-4 text-left font-bold disabled:opacity-60 ${
                current === message ? "border-2 border-ring bg-muted" : "border-border bg-card"
              }`}
            >
              <span className="min-w-0 break-words">{text.messages[message]}</span>
              {current === message && (
                <span className="shrink-0 text-xs font-semibold text-muted-foreground">
                  {text.current}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}
