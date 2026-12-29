import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import type { NextRound } from "@/application/edit-competition";
import { competitionDay, TIME_ZONE } from "@/domain/competition";
import { numberRounds } from "@/domain/rounds";

const text = messages.rounds;
const hour = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const day = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** « Demi-finale 2, mer. 10 juin 20:35 »: the evening of the competition, as on the event page. */
const nameOf = (round: NextRound & { number: number }) =>
  text.at(
    text.label(round.round, round.number),
    `${day.format(new Date(`${competitionDay(round.startsAt)}T12:00:00Z`))} ${hour.format(new Date(round.startsAt))}`,
  );

/**
 * Where a heat or a semi-final leads (#3048): said when its race has a single next round, chosen by
 * the admin when it has several.
 */
export function NextRoundCard({
  slug,
  rounds,
  action,
}: {
  slug: string;
  rounds: NextRound[];
  action: (data: FormData) => void | Promise<void>;
}) {
  const numbered = numberRounds(rounds);
  const chosen = numbered.find((r) => r.chosen);
  return (
    <section
      aria-labelledby="next-round"
      className="flex flex-col gap-2 rounded-card border border-border bg-card p-3.5"
    >
      <h2 id="next-round" className="font-bold">
        {text.next}
      </h2>
      {numbered.length === 0 ? (
        <p className="text-sm">{text.nextNone}</p>
      ) : numbered.length === 1 && chosen ? (
        <p className="text-sm">{nameOf(chosen)}</p>
      ) : (
        <form action={action} className="flex flex-col gap-2">
          <input type="hidden" name="eventSlug" value={slug} />
          {!chosen && <p className="text-sm font-semibold text-accent-text">{text.nextToChoose}</p>}
          <select
            // The saved choice comes back with the page: the list starts again from it.
            key={chosen?.slug ?? ""}
            name="next"
            required
            aria-labelledby="next-round"
            defaultValue={chosen?.slug ?? ""}
            className="min-h-12 w-full rounded-xl border-2 border-border bg-background px-3 text-base"
          >
            {!chosen && (
              <option value="" disabled>
                {text.nextPick}
              </option>
            )}
            {numbered.map((r) => (
              <option key={r.slug} value={r.slug}>
                {nameOf(r)}
              </option>
            ))}
          </select>
          <SubmitButton variant="outline" pendingLabel={messages.startList.saving}>
            {text.nextSubmit}
          </SubmitButton>
        </form>
      )}
    </section>
  );
}
