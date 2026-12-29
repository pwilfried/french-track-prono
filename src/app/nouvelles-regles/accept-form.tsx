"use client";

import { useState } from "react";

import { SubmitButton } from "@/components/account/submit-button";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { messages } from "../messages.fr";
import { acceptRulesAction, type AcceptRulesState } from "./actions";

const text = messages.consent.rulesChanged;

export function AcceptForm({ next }: { next: string }) {
  const [state, form] = useSafeActionState<AcceptRulesState>(acceptRulesAction, {});
  const [accepted, setAccepted] = useState(false);
  const error = state.error ? messages.errors[state.error] : undefined;

  return (
    <form {...form} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-card border border-border bg-card p-4">
        <input
          type="checkbox"
          name="accept"
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "accept-error" : undefined}
          className="size-6 shrink-0 accent-primary"
        />
        <span className="font-bold">{text.accept}</span>
      </label>
      {error ? (
        <p id="accept-error" role="alert" className="text-sm font-semibold text-accent-text">
          {error}
        </p>
      ) : null}
      <SubmitButton variant="game" pendingLabel={text.submitting} disabled={!accepted}>
        {text.submit}
      </SubmitButton>
    </form>
  );
}
