"use client";

import { useActionState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";

import { validateDraftAction, type BidFormState } from "./bid-actions";
import { PlayFieldset } from "@/components/sanctions/suspension";

const text = messages.catalogue.draft;

/** « Valider mon brouillon » (#1167): one action, the button says it is under way. */
export function ValidateDraftForm({ leagueId }: { leagueId: string }) {
  const [state, action] = useActionState<BidFormState, FormData>(validateDraftAction, {});
  return (
    <PlayFieldset>
      <form action={action} className="flex flex-col gap-2">
        <input type="hidden" name="league" value={leagueId} />
        <SubmitButton pendingLabel={text.validating} className="w-full">
          {text.validate}
        </SubmitButton>
        {state.error && (
          <p role="alert" className="text-sm font-semibold text-accent-text">
            {messages.errors[state.error]}
          </p>
        )}
      </form>
    </PlayFieldset>
  );
}
