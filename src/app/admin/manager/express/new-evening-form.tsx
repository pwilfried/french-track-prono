"use client";

import { useActionState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";

import { createExpressEveningAction, type ExpressCreateState } from "./actions";

const t = messages.managerExpress;

/** A new evening from a coming competition (#2039). */
export function NewEveningForm({
  competitions,
}: {
  competitions: { slug: string; name: string; dates: string }[];
}) {
  const [state, action] = useActionState<ExpressCreateState, FormData>(
    createExpressEveningAction,
    {},
  );
  if (competitions.length === 0)
    return <p className="text-sm text-muted-foreground">{t.noCompetition}</p>;
  return (
    <form
      action={action}
      aria-label={t.newEvening}
      className="flex flex-col gap-3 rounded-card border border-border bg-card p-3.5"
    >
      <label className="flex flex-col gap-1.5">
        <span className="font-semibold">{t.competition}</span>
        <select
          name="competition"
          required
          className="min-h-11 rounded-xl border-2 border-border bg-card px-2 text-base"
        >
          {competitions.map((c) => (
            <option key={c.slug} value={c.slug}>
              {`${c.name}, ${c.dates}`}
            </option>
          ))}
        </select>
      </label>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      <SubmitButton pendingLabel={t.creating}>{t.create}</SubmitButton>
    </form>
  );
}
