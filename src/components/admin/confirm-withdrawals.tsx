"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import type { StartListPick } from "@/application/set-start-list";
import { SubmitButton } from "@/components/account/submit-button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const text = messages.startList.withdraw;

/**
 * Inside the form of a start list (#3049): the athletes it leaves out that players picked, each
 * with how many. Only its own button sends the form again, with their ids in `confirmed`.
 */
export function ConfirmWithdrawals({ toConfirm }: { toConfirm?: StartListPick[] }) {
  // An answer of the server is put aside by « Annuler »; saving again brings a new one.
  const [dismissed, setDismissed] = useState<StartListPick[] | null>(null);
  const picks = toConfirm && toConfirm !== dismissed ? toConfirm : [];
  const open = picks.length > 0;
  const close = () => setDismissed(toConfirm ?? null);
  return (
    <BottomSheet open={open} onClose={close} title={text.title}>
      {open && (
        <div className="flex flex-col gap-3">
          <input
            type="hidden"
            name="confirmed"
            value={JSON.stringify(picks.map((p) => p.athleteId))}
          />
          <ul className="flex flex-col gap-2">
            {picks.map((p) => (
              <li key={p.athleteId} className="rounded-xl bg-muted p-3">
                <span className="block break-words font-semibold">{p.name}</span>
                <span className="block text-sm text-muted-foreground">
                  {text.players(p.players)}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm">{text.body(picks.length)}</p>
          <SubmitButton pendingLabel={messages.startList.saving}>{text.confirm}</SubmitButton>
          <button
            type="button"
            onClick={close}
            className={cn(buttonVariants({ variant: "outline" }), "w-full")}
          >
            {text.cancel}
          </button>
        </div>
      )}
    </BottomSheet>
  );
}
