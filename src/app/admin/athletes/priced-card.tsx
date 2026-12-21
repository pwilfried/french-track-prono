import { SubmitButton } from "@/components/account/submit-button";

import { messages } from "../../messages.fr";
import { applyProposedPricesAction } from "./actions";

const text = messages.adminAthletes.proposedPrices;

/** "Appliquer les n prix proposés" (#2010): one tap, then "Annuler" on the next screen. */
export function PricedCard({ count, withoutMark }: { count: number; withoutMark: number }) {
  return (
    <section
      aria-label={text.apply(count)}
      className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
    >
      <p className="text-sm text-muted-foreground">{text.hint}</p>
      {withoutMark > 0 && (
        <p className="text-sm text-muted-foreground">{text.withoutMark(withoutMark)}</p>
      )}
      <form action={applyProposedPricesAction}>
        <SubmitButton pendingLabel={text.pending} className="min-h-11 w-full">
          {text.apply(count)}
        </SubmitButton>
      </form>
    </section>
  );
}
