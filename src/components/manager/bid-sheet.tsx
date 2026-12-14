"use client";

import { useActionState, useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { Check } from "@/components/game/icons";
import { buttonVariants } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type { ErrorCode } from "@/application/errors";
import { MAX_BID_DIGITS } from "@/domain/manager-bid";

const text = messages.catalogue;
const step =
  "grid size-11 shrink-0 place-items-center rounded-xl border-2 border-border text-lg font-bold";

export type BidSheetState = { error?: ErrorCode };

/**
 * The bid over the list (#1483): a bottom sheet with − / amount / +, bounded between the price and
 * the credits, what is left after the bid and the secret. The amount lives in the component, so
 * closing the sheet keeps the draft; the confirmation shows in the sheet, where the player is.
 * The server action is passed in, so the sheet has a story.
 */
export function BidSheet({
  open,
  onClose,
  action,
  leagueId,
  athleteId,
  name,
  price,
  current,
  credits,
  draft = false,
}: {
  open: boolean;
  onClose: () => void;
  action: (previous: BidSheetState, data: FormData) => Promise<BidSheetState>;
  leagueId: string;
  athleteId: string;
  name: string;
  price: number;
  current: number | null;
  /** The most this bid can be: the credits left, with those of the current bid on the athlete. */
  credits: number;
  draft?: boolean;
}) {
  const [amount, setAmount] = useState(String(current ?? price));
  const [saved, setSaved] = useState<string | null>(null);
  const [state, formAction] = useActionState<BidSheetState, FormData>(async (previous, data) => {
    const result = await action(previous, data);
    if (!result.error) {
      const withdrawn = data.get("intent") === "withdraw";
      setSaved(
        withdrawn
          ? text.sheet.withdrawn
          : draft
            ? text.sheet.savedDraft(Number(data.get("amount")))
            : text.sheet.saved(Number(data.get("amount"))),
      );
    } else setSaved(null);
    return result;
  }, {});
  // Never under the price; never over the credits, unless they are short of the price anyway
  // (the server then says why).
  const max = Math.max(price, Math.min(credits, 10 ** MAX_BID_DIGITS - 1));
  const nudge = (by: number) =>
    setAmount(String(Math.min(max, Math.max(price, (Number(amount) || price) + by))));
  const close = () => {
    setSaved(null);
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={close} title={text.sheet.title(name)}>
      <form action={formAction} noValidate className="flex flex-col gap-3">
        <input type="hidden" name="league" value={leagueId} />
        <input type="hidden" name="athlete" value={athleteId} />
        {draft && <input type="hidden" name="draft" value="1" />}
        <p className="text-sm font-semibold text-muted-foreground">
          {text.sheet.startPrice(price)}
        </p>
        <div className="flex items-center justify-center gap-3">
          <button type="button" aria-label={text.less} onClick={() => nudge(-1)} className={step}>
            −
          </button>
          <input
            type="number"
            name="amount"
            aria-label={draft ? text.draft.amountLabel(name) : text.bidLabel(name)}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            min={price}
            max={max}
            step={1}
            inputMode="numeric"
            required
            className="min-h-14 w-24 shrink-0 rounded-xl border-2 border-border bg-card px-1 text-center font-game text-3xl font-black tabular-nums"
          />
          <button type="button" aria-label={text.more} onClick={() => nudge(1)} className={step}>
            +
          </button>
        </div>
        <p className="text-center text-sm text-muted-foreground">
          <span className="font-game font-bold tabular-nums">
            {text.leftAfter(Math.max(0, credits - (Number(amount) || 0)))}
          </span>
          <br />
          {text.othersCantSee}
        </p>
        <SubmitButton pendingLabel={text.bidding} intent="bid">
          {text.confirm}
        </SubmitButton>
        {current !== null && (
          <SubmitButton pendingLabel={text.bidding} intent="withdraw" variant="muted" noValidate>
            {text.withdraw}
          </SubmitButton>
        )}
        <button
          type="button"
          onClick={close}
          className={`${buttonVariants({ variant: "outline" })} text-sm`}
        >
          {text.sheet.close}
        </button>
        {saved && !state.error && (
          <p
            role="status"
            className="flex items-start gap-2 rounded-xl bg-success/15 p-3 text-sm font-semibold text-success-text"
          >
            <Check className="mt-0.5 shrink-0" />
            {saved}
          </p>
        )}
        {state.error && (
          <p role="alert" className="text-sm font-semibold text-accent-text">
            {messages.errors[state.error]}
          </p>
        )}
      </form>
    </BottomSheet>
  );
}
