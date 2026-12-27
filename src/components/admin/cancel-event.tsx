"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { messages } from "@/app/messages.fr";
import type { CancellationEffects } from "@/application/cancel-event";
import { SubmitButton } from "@/components/account/submit-button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { buttonVariants } from "@/components/ui/button";
import type { Cancellation } from "@/domain/event-cancellation";
import { cn } from "@/lib/utils";

import {
  CancellationForm,
  Refused,
  type CancellationAction,
  type CancellationState,
  type ChangeLine,
} from "./cancellation-form";

const text = messages.adminEvent.cancellation;

/** Nothing to give back, no team: no line for them. */
const changesOf = (effects: CancellationEffects): ChangeLine[] =>
  (["players", "jokers", "teams"] as const)
    .filter((kind) => kind === "players" || effects[kind] > 0)
    .map((kind) => ({ count: effects[kind], label: text.effect[kind](effects[kind]) }));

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
  action: CancellationAction;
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
          <CancellationForm
            slug={slug}
            changes={effects ? changesOf(effects) : []}
            submitLabel={text.title}
            footnote={text.undoable}
            action={action}
          >
            <Link
              href={postponeHref}
              onClick={() => setOpen(false)}
              className={cn(buttonVariants({ variant: "outline" }), "w-full")}
            >
              {text.postponed}
            </Link>
          </CancellationForm>
        )}
      </BottomSheet>
    </>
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
  action: CancellationAction;
}) {
  const [state, send] = useActionState<CancellationState, FormData>(action, {});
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
