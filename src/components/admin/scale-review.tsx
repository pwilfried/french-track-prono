"use client";

import { useActionState, useId, useState } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { MAX_CORRECTION_REASON } from "@/application/edit-competition";
import { SubmitButton } from "@/components/account/submit-button";
import { SECTION_TITLE } from "@/components/game/section-title";
import { ANNOUNCEMENT_SUBTITLE_MAX, ANNOUNCEMENT_TITLE_MAX } from "@/domain/community";
import type { ScaleChange } from "@/domain/scale";
import { cn } from "@/lib/utils";

const text = messages.scale;

type Announcement = { title: string; subtitle: string };

/** « À partir de quand »: the next competition ("next"), or the one under way to correct (slug). */
export type ScaleWhen = {
  value: string;
  title: string;
  hint: string;
  /** The label of the button that saves. */
  save: string;
  /** Written for the admin, who may change it. */
  announcement: Announcement;
};

const FIELD =
  "min-h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-base font-normal";

/**
 * The end of the review (#1310): when the changes start, what the players are told, and the one
 * button that saves everything. A correction always tells the players, and says why.
 */
export function ScaleReview({
  changes,
  whens,
  action,
}: {
  changes: ScaleChange[];
  whens: ScaleWhen[];
  action: (state: { error?: ErrorCode }, data: FormData) => Promise<{ error?: ErrorCode }>;
}) {
  const [state, submit] = useActionState(action, {});
  const [chosen, setChosen] = useState(whens[0]!.value);
  const [notify, setNotify] = useState(true);
  const [reason, setReason] = useState<string>(text.reasonDefault);
  // What the admin rewrote, per choice: kept when they look at another one or on an error.
  const [rewritten, setRewritten] = useState<Record<string, Announcement>>({});
  const switchId = useId();

  const when = whens.find((w) => w.value === chosen) ?? whens[0]!;
  const correcting = when.value !== "next";
  const told = correcting || notify;
  const announcement = rewritten[when.value] ?? when.announcement;
  const rewrite = (change: Partial<Announcement>) =>
    setRewritten({ ...rewritten, [when.value]: { ...announcement, ...change } });

  return (
    // React resets a form once sent: refused, the choice and the texts must stay as they are.
    <form
      action={submit}
      onReset={(event) => event.preventDefault()}
      className="flex flex-col gap-4"
    >
      {changes.map((c) => (
        <input key={c.key} type="hidden" name={c.key} value={c.after} />
      ))}
      <fieldset className="flex flex-col gap-2">
        <legend className={cn(SECTION_TITLE, "mb-2")}>{text.when.title}</legend>
        {whens.map((w) => (
          <label
            key={w.value}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-card border-2 bg-card p-3.5 has-focus-visible:ring-4 has-focus-visible:ring-ring",
              w.value === when.value ? "border-game-gold-stroke" : "border-border",
            )}
          >
            <input
              type="radio"
              name="when"
              value={w.value}
              checked={w.value === when.value}
              onChange={() => setChosen(w.value)}
              className="mt-0.5 size-5 shrink-0 accent-game-gold-stroke focus-visible:outline-none"
            />
            <span className="min-w-0">
              <span className="block font-bold">{w.title}</span>
              <span className="block text-sm text-muted-foreground [overflow-wrap:anywhere]">
                {w.hint}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      {correcting && (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {text.reason}
          <input
            name="reason"
            required
            maxLength={MAX_CORRECTION_REASON}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className={FIELD}
          />
        </label>
      )}

      <div className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5">
        <button
          type="button"
          role="switch"
          aria-checked={told}
          aria-labelledby={`${switchId}-label`}
          aria-describedby={`${switchId}-hint`}
          disabled={correcting}
          onClick={() => setNotify(!notify)}
          className="flex min-h-11 items-center gap-3 rounded-xl text-left focus-visible:ring-4 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="min-w-0 flex-1">
            <span id={`${switchId}-label`} className="block font-bold">
              {text.notify.label}
            </span>
            <span id={`${switchId}-hint`} className="block text-sm text-muted-foreground">
              {correcting ? text.notify.forced : notify ? text.notify.on : text.notify.off}
            </span>
          </span>
          <span
            aria-hidden
            className={cn(
              "flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none",
              told ? "bg-primary" : "bg-muted-foreground/40",
              correcting && "opacity-60",
            )}
          >
            <span
              className={cn(
                "size-6 rounded-full bg-white shadow transition-transform motion-reduce:transition-none",
                told && "translate-x-5",
              )}
            />
          </span>
        </button>
        {told && (
          <>
            <input type="hidden" name="notify" value="on" />
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {text.notify.title}
              <input
                name="title"
                required
                maxLength={ANNOUNCEMENT_TITLE_MAX}
                value={announcement.title}
                onChange={(event) => rewrite({ title: event.target.value })}
                className={FIELD}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              {text.notify.subtitle}
              <textarea
                name="subtitle"
                rows={3}
                maxLength={ANNOUNCEMENT_SUBTITLE_MAX}
                value={announcement.subtitle}
                onChange={(event) => rewrite({ subtitle: event.target.value })}
                className={cn(FIELD, "py-2")}
              />
            </label>
          </>
        )}
      </div>

      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      <SubmitButton variant="game" pendingLabel={correcting ? text.correcting : text.saving}>
        {when.save}
      </SubmitButton>
    </form>
  );
}
