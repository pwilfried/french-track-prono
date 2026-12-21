import { SubmitButton } from "@/components/account/submit-button";

import { messages } from "../../messages.fr";
import { linkSafeWikidataAction } from "./actions";

const text = messages.adminAthletes.safeLinks;

/** "Relier les n liens sûrs" (#2009): one tap, then "Annuler" on the next screen. */
export function SafeLinksCard({ count }: { count: number }) {
  return (
    <section
      aria-label={text.take(count)}
      className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
    >
      <p className="text-sm text-muted-foreground">{text.hint}</p>
      <form action={linkSafeWikidataAction}>
        <SubmitButton pendingLabel={text.pending} className="min-h-11 w-full">
          {text.take(count)}
        </SubmitButton>
      </form>
    </section>
  );
}
