import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { MySuggestion } from "@/application/suggestions";
import { SUGGESTION_STATUSES } from "@/domain/suggestion";
import { Bulb } from "@/components/game/icons";

import { SuggestionStatusChip } from "./suggestion-status";

const text = messages.suggestions;
const PROPOSE =
  "inline-flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-6 font-bold text-primary-foreground hover:bg-primary/90";

/**
 * « Mes suggestions » (#1349): one card per suggestion, its kind, date and status, the text, and
 * the team's reply if any; the legend of the statuses; « Proposer une idée » at the bottom.
 * `suggestions: null`: they could not be read.
 */
export function SuggestionList({
  suggestions,
  remainingToday,
}: {
  suggestions: MySuggestion[] | null;
  remainingToday: number;
}) {
  if (suggestions === null) {
    return (
      <p role="alert" className="rounded-card bg-muted p-4 font-semibold">
        {text.list.unavailable}
      </p>
    );
  }
  if (suggestions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-card border border-border bg-card px-4 py-8 text-center">
        <Bulb aria-hidden="true" className="size-12 text-muted-foreground" />
        <p className="text-muted-foreground">{text.list.empty}</p>
        <Link href="/profil/idee" className={PROPOSE}>
          {text.list.propose}
        </Link>
      </div>
    );
  }
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {text.list.summary(suggestions.length, remainingToday)}
      </p>
      <ul className="flex flex-col gap-3">
        {suggestions.map((s) => (
          <li
            key={s.id}
            className="flex flex-col gap-2 rounded-card border border-border bg-card p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 text-sm font-semibold text-muted-foreground">
                {text.kind[s.kind]} · {text.list.sentOn(s.createdAt)}
              </p>
              <SuggestionStatusChip status={s.status} />
            </div>
            {/* Plain text, as typed: line breaks kept, nothing turned into a link. */}
            <p className="whitespace-pre-line break-words">{s.text}</p>
            {s.reply && (
              <div className="rounded-xl bg-brand-soft px-3 py-2 text-brand-ink">
                <p className="text-xs font-bold uppercase tracking-wide">{text.list.reply}</p>
                <p className="whitespace-pre-line break-words text-sm">{s.reply}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
      <section aria-labelledby="suggestion-legend" className="flex flex-col gap-2">
        <h2
          id="suggestion-legend"
          className="text-xs font-bold uppercase tracking-wider text-muted-foreground"
        >
          {text.list.legend}
        </h2>
        <ul className="flex flex-col gap-1.5 text-sm">
          {SUGGESTION_STATUSES.map((status) => (
            <li key={status} className="flex flex-wrap items-center gap-2">
              <SuggestionStatusChip status={status} />
              <span className="text-muted-foreground">{text.statusHelp[status]}</span>
            </li>
          ))}
        </ul>
      </section>
      <Link href="/profil/idee" className={PROPOSE}>
        {text.list.propose}
      </Link>
    </>
  );
}
