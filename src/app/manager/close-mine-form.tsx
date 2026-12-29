"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { buttonVariants } from "@/components/ui/button";

import { closeMyMercatoAction, type BidFormState } from "./bid-actions";
import { PlayFieldset } from "@/components/sanctions/suspension";
import { useSafeActionState } from "@/lib/use-safe-action-state";

const text = messages.catalogue;

/**
 * « J'ai fini mon mercato » (#1166): after a confirmation, the player bids no more until the
 * season; their bids under way are resolved at the close of the round. Disabled, with what is
 * missing (`blocked`), while their team is not compliant.
 */
export function CloseMineForm({ leagueId, blocked }: { leagueId: string; blocked: string | null }) {
  const [state, form] = useSafeActionState<BidFormState>(closeMyMercatoAction, {});
  const [confirming, setConfirming] = useState(false);
  return (
    <PlayFieldset>
      <form {...form} className="flex flex-col gap-2 border-t border-border pt-3">
        <input type="hidden" name="league" value={leagueId} />
        {blocked !== null ? (
          <>
            <button
              type="button"
              disabled
              aria-describedby="close-mine-blocked"
              className={`${buttonVariants({ variant: "muted" })} w-full`}
            >
              {text.closeMine}
            </button>
            <p id="close-mine-blocked" className="text-sm text-muted-foreground">
              {blocked}
            </p>
          </>
        ) : confirming ? (
          <>
            <p className="text-sm font-semibold">{text.closeMineConfirm}</p>
            <div className="flex gap-2">
              <SubmitButton pendingLabel={text.finishing} className="flex-1">
                {text.closeMineYes}
              </SubmitButton>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className={`${buttonVariants({ variant: "muted" })} flex-1`}
              >
                {text.cancel}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{text.closeMineHint}</p>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className={`${buttonVariants({ variant: "muted" })} w-full`}
            >
              {text.closeMine}
            </button>
          </>
        )}
        {state.error && (
          <p role="alert" className="text-sm font-semibold text-accent-text">
            {messages.errors[state.error]}
          </p>
        )}
      </form>
    </PlayFieldset>
  );
}
