"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { messages } from "@/app/messages.fr";
import type { CancellationEffects } from "@/application/cancel-event";
import type { ErrorCode } from "@/application/errors";
import { SubmitButton } from "@/components/account/submit-button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { buttonVariants } from "@/components/ui/button";
import {
  CANCEL_REASONS,
  cancellationOf,
  MAX_CANCEL_NOTE,
  type CancelReason,
  type Cancellation,
} from "@/domain/event-cancellation";
import { cn } from "@/lib/utils";

const text = messages.adminEvent.cancellation;

type State = { error?: ErrorCode };
type Action = (state: State, data: FormData) => Promise<State>;

function Refused({ error }: State) {
  return error ? (
    <p role="alert" className="text-sm font-semibold text-accent-text">
      {messages.errors[error]}
    </p>
  ) : null;
}

/**
 * « L'épreuve n'a pas eu lieu » (#2302): a sheet over the page of the event, with a required reason
 * the players read and what the cancellation changes, counted by the database (`effects` null: not
 * read, the sheet still works). A postponed event is not cancelled: its time changes instead.
 */
export function CancelEvent({
  slug,
  subtitle,
  effects,
  postponeHref,
  action,
}: {
  slug: string;
  /** « Perche hommes, 19:35 ». */
  subtitle: string;
  effects: CancellationEffects | null;
  /** The page with the settings of the event open. */
  postponeHref: string;
  action: Action;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(buttonVariants({ variant: "outline" }), "w-full")}
      >
        {text.open}
      </button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={text.title}
        header={<p className="-mt-2 text-sm text-muted-foreground">{subtitle}</p>}
      >
        {/* A new form each time: the reason of a sheet closed does not come back. */}
        {open && (
          <CancelForm
            slug={slug}
            effects={effects}
            postponeHref={postponeHref}
            action={action}
            onLeave={() => setOpen(false)}
          />
        )}
      </BottomSheet>
    </>
  );
}

function CancelForm({
  slug,
  effects,
  postponeHref,
  action,
  onLeave,
}: {
  slug: string;
  effects: CancellationEffects | null;
  postponeHref: string;
  action: Action;
  onLeave: () => void;
}) {
  const [state, send] = useActionState<State, FormData>(action, {});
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
      {effects && (
        <section aria-label={text.effects}>
          <h3 className="text-sm font-bold">{text.effects}</h3>
          <ul>
            {(["players", "jokers", "teams"] as const)
              // Nothing to give back, no team: no line for them.
              .filter((kind) => kind === "players" || effects[kind] > 0)
              .map((kind) => (
                <li
                  key={kind}
                  className="flex items-baseline gap-3 border-t border-border py-2 text-sm first:border-t-0"
                >
                  <span className="w-12 shrink-0 text-right font-display text-xl font-extrabold tabular-nums">
                    {effects[kind]}
                  </span>
                  <span className="min-w-0">{text.effect[kind](effects[kind])}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
      <Refused {...state} />
      <div className="flex flex-col gap-2">
        <SubmitButton pendingLabel={text.cancelling} disabled={!ready}>
          {ready ? text.title : text.pick}
        </SubmitButton>
        <Link
          href={postponeHref}
          onClick={onLeave}
          className={cn(buttonVariants({ variant: "outline" }), "w-full")}
        >
          {text.postponed}
        </Link>
      </div>
      <p className="text-center text-sm text-muted-foreground">{text.undoable}</p>
    </form>
  );
}

/** The event cancelled, why and what it changed, with « Rétablir l'épreuve » (#2302). */
export function CancelledEvent({
  slug,
  cancellation,
  effects,
  action,
}: {
  slug: string;
  cancellation: Cancellation;
  effects: CancellationEffects | null;
  action: Action;
}) {
  const [state, send] = useActionState<State, FormData>(action, {});
  return (
    <section
      aria-labelledby="epreuve-annulee"
      className="flex flex-col gap-3 rounded-card border-2 border-secondary bg-card p-4"
    >
      <div role="status">
        <h2 id="epreuve-annulee" className="font-display text-lg font-extrabold">
          {text.cancelled}
        </h2>
        <p className="text-sm break-words">
          {messages.cancellation.why(cancellation)}.
          {effects && ` ${text.summary(effects.players, effects.jokers)}`}
        </p>
      </div>
      <form action={send} className="flex flex-col gap-2">
        <input type="hidden" name="slug" value={slug} />
        <Refused {...state} />
        <SubmitButton variant="outline" pendingLabel={text.restoring}>
          {text.restore}
        </SubmitButton>
      </form>
    </section>
  );
}
