"use client";

import { useActionState, useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { SubmitButton } from "@/components/account/submit-button";
import {
  CANCEL_REASONS,
  cancellationOf,
  MAX_CANCEL_NOTE,
  type CancelReason,
} from "@/domain/event-cancellation";
import { cn } from "@/lib/utils";

const text = messages.adminEvent.cancellation;

export type CancellationState = { error?: ErrorCode };
export type CancellationAction = (
  state: CancellationState,
  data: FormData,
) => Promise<CancellationState>;

export function Refused({ error }: CancellationState) {
  return error ? (
    <p role="alert" className="text-sm font-semibold text-accent-text">
      {messages.errors[error]}
    </p>
  ) : null;
}

/** What changes, one line: the number set apart, then what it counts. */
export type ChangeLine = { count: number; label: string };

/**
 * The form of a cancellation, for one event (#2302) or the rest of a competition (#2383): a required
 * reason the players read, what changes, then the button.
 */
export function CancellationForm({
  slug,
  changes,
  submitLabel,
  footnote,
  action,
  children,
}: {
  /** Of the event or of the competition. */
  slug: string;
  /** Empty: not read. */
  changes: ChangeLine[];
  submitLabel: string;
  footnote: string;
  action: CancellationAction;
  /** Another way out, under the button. */
  children?: ReactNode;
}) {
  const [state, send] = useActionState<CancellationState, FormData>(action, {});
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [note, setNote] = useState("");
  const ready = cancellationOf(reason ?? "", note) !== null;

  return (
    <form action={send} className="flex flex-col gap-4">
      <input type="hidden" name="slug" value={slug} />
      {/* Buttons, not radios: React empties the fields of a form once its action has answered. */}
      <input type="hidden" name="reason" value={reason ?? ""} />
      <input type="hidden" name="note" value={note} />
      <fieldset>
        <legend className="mb-2 text-sm font-bold">{text.why}</legend>
        <div className="grid grid-cols-2 gap-2">
          {CANCEL_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={r === reason}
              onClick={() => setReason(r)}
              className={cn(
                "flex min-h-12 items-center justify-center rounded-xl border-2 px-2 text-center text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                r === reason ? "border-foreground bg-foreground text-background" : "border-border",
              )}
            >
              {text.reasons[r]}
            </button>
          ))}
        </div>
      </fieldset>
      {reason === "other" && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {text.note}
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={MAX_CANCEL_NOTE}
            className="min-h-12 w-full rounded-xl border-2 border-border bg-card px-3 text-base"
          />
          <span className="text-sm font-normal text-muted-foreground">
            {text.noteHint(MAX_CANCEL_NOTE)}
          </span>
        </label>
      )}
      {changes.length > 0 && (
        <section aria-label={text.effects}>
          <h3 className="text-sm font-bold">{text.effects}</h3>
          <ul>
            {changes.map(({ count, label }) => (
              <li
                key={label}
                className="flex items-baseline gap-3 border-t border-border py-2 text-sm first:border-t-0"
              >
                <span className="w-12 shrink-0 text-right font-display text-xl font-extrabold tabular-nums">
                  {count}
                </span>
                <span className="min-w-0">{label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Refused {...state} />
      <div className="flex flex-col gap-2">
        <SubmitButton pendingLabel={text.cancelling} disabled={!ready}>
          {ready ? submitLabel : text.pick}
        </SubmitButton>
        {children}
      </div>
      <p className="text-center text-sm text-muted-foreground">{footnote}</p>
    </form>
  );
}
