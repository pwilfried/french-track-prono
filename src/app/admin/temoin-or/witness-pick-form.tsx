"use client";

import { useActionState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";

import { pickWitnessAction, type PickState } from "./actions";

const text = messages.adminTrophies;
const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-base";

const OUTCOME = {
  saved: text.witnessSavedPick,
  pending: text.witnessPendingSaved,
  unchanged: text.witnessUnchanged,
  not_team: text.witnessNotTeam,
} as const;

/** The account of the Témoin d'or, chosen in the list of the team only (#1315). */
export function WitnessPickForm({
  candidates,
  currentId,
}: {
  candidates: { id: string; pseudo: string }[];
  currentId: string | null;
}) {
  const [state, action] = useActionState<PickState, FormData>(pickWitnessAction, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <label htmlFor="account" className="text-sm font-semibold">
        {text.witnessPick}
      </label>
      <select id="account" name="account" defaultValue={currentId ?? ""} required className={field}>
        <option value="" disabled>
          {text.witnessChoose}
        </option>
        {candidates.map((c) => (
          <option key={c.id} value={c.id}>
            {c.pseudo}
          </option>
        ))}
      </select>
      <p className="text-sm text-muted-foreground">{text.witnessPickHelp}</p>
      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="correct" className="size-5" />
        {text.witnessCorrect}
      </label>
      <SubmitButton pendingLabel={text.saving} variant="muted">
        {text.save}
      </SubmitButton>
      {state.error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[state.error]}
        </p>
      )}
      {state.outcome && (
        <p
          role={state.outcome === "not_team" ? "alert" : "status"}
          className={
            state.outcome === "not_team"
              ? "text-sm font-semibold text-accent-text"
              : "text-sm font-semibold text-success-text"
          }
        >
          {OUTCOME[state.outcome]}
        </p>
      )}
    </form>
  );
}
