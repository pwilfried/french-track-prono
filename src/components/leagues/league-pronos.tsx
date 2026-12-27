import Link from "next/link";
import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { PredictCard } from "@/components/my-predictions/predict-card";
import type { DisciplineFamily } from "@/domain/discipline";
import type { Cancellation } from "@/domain/event-cancellation";
import { cn } from "@/lib/utils";

const text = messages.leagues.pronos;

/** A final of the league as the « Pronos » tab shows it. */
export type PronoFinal = {
  id: string;
  slug: string;
  /** « 200 m femmes ». */
  name: string;
  family: DisciplineFamily | null;
  /** The name of its competition. */
  competition: string;
  startsAt: string;
  lockAt: string;
  /** My podium, 1st to 3rd (null: « autre athlète »); null: no prediction. */
  podium: (string | null)[] | null;
  /** An open final with my podium: the other leagues it counts in, the joker played here. */
  leagues?: { others: number; joker: string | null };
  /** Finished: its winner and the points it made me in the league (null: none yet). */
  winner?: string | null;
  points?: number | null;
  /** Cancelled (#2302): no winner, no points, and its own page to read why. */
  cancellation?: Cancellation | null;
};

const sectionTitle = "font-game text-lg font-black tracking-wide uppercase";

/**
 * The « Pronos » tab of a league (#1447): the competition picker, « À pronostiquer » (the closest
 * evening first, five cards at most, the others folded by competition), « En cours · pronos
 * fermés » with my podium, and « Terminées », folded, with the points each made me here.
 */
export function LeaguePronos({
  leagueId,
  picker,
  first,
  rest,
  live,
  finished,
  now,
}: {
  leagueId: string;
  picker: ReactNode;
  first: PronoFinal[];
  rest: { competition: string; events: PronoFinal[] }[];
  live: PronoFinal[];
  finished: PronoFinal[];
  now: Date;
}) {
  const hidden = rest.reduce((n, g) => n + g.events.length, 0);
  const card = (f: PronoFinal) => (
    <li key={f.id}>
      <PredictCard
        name={f.name}
        family={f.family}
        competition={f.competition}
        startsAt={f.startsAt}
        lockAt={f.lockAt}
        now={now}
        href={`/epreuves/${f.slug}?ligue=${leagueId}`}
        podium={f.podium}
        leagues={f.leagues}
      />
    </li>
  );
  return (
    <div className="flex flex-col gap-5">
      {picker}

      <section aria-labelledby="pronos-open" className="flex flex-col gap-3">
        <h2 id="pronos-open" className={cn(sectionTitle, "text-game-gold-text")}>
          {text.toPredict}
        </h2>
        {first.length === 0 ? (
          <p className="rounded-2xl bg-game-card p-4 text-sm text-game-ink-soft">
            {text.toPredictEmpty}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">{first.map(card)}</ul>
        )}
        {hidden > 0 && (
          <details className="group flex flex-col gap-3">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center rounded-xl border border-game-edge px-4 font-bold text-game-ink [&::-webkit-details-marker]:hidden">
              {text.seeMore(hidden)}
            </summary>
            <div className="mt-3 flex flex-col gap-4">
              {rest.map((g) => (
                <section
                  key={g.competition}
                  aria-label={g.competition}
                  className="flex flex-col gap-2"
                >
                  <h3 className="text-sm font-bold text-game-ink-soft">{g.competition}</h3>
                  <ul className="flex flex-col gap-3">{g.events.map(card)}</ul>
                </section>
              ))}
            </div>
          </details>
        )}
      </section>

      {live.length > 0 && (
        <section aria-labelledby="pronos-live" className="flex flex-col gap-1">
          <h2 id="pronos-live" className={cn(sectionTitle, "text-game-alert-text")}>
            {text.live}
          </h2>
          <ul className="flex flex-col">
            {live.map((f) => (
              <li key={f.id} className="border-b border-game-edge last:border-b-0">
                <Link
                  href={`/epreuves/${f.slug}?ligue=${leagueId}`}
                  className="flex min-h-14 items-start gap-3 py-2.5 focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold break-words">{f.name}</span>
                    <span className="block text-sm text-game-ink-soft">
                      {f.podium
                        ? text.myPodium(f.podium.map((a) => a ?? text.other).join(", "))
                        : text.noPodium}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm text-game-ink-soft">{f.competition}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {finished.length > 0 && (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <h2 className={cn(sectionTitle, "text-game-ink-soft")}>
              {text.finished(finished.length)}
            </h2>
            <span
              aria-hidden
              className="text-game-ink-soft transition-transform group-open:rotate-180 motion-reduce:transition-none"
            >
              ▾
            </span>
          </summary>
          <ul className="flex flex-col">
            {finished.map((f) => (
              <li key={f.id} className="border-b border-game-edge last:border-b-0">
                <Link
                  href={
                    f.cancellation
                      ? `/epreuves/${f.slug}?ligue=${leagueId}`
                      : `/ligues/${leagueId}/epreuves/${f.slug}`
                  }
                  className="flex min-h-14 items-center gap-3 py-2.5 focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold break-words">{f.name}</span>
                    {f.cancellation && (
                      <span className="block text-sm break-words text-game-ink-soft">
                        {messages.cancellation.why(f.cancellation)}
                      </span>
                    )}
                    {f.winner && (
                      <span className="block text-sm text-game-ink-soft">
                        {text.winner(f.winner)}
                      </span>
                    )}
                  </span>
                  {f.cancellation && (
                    <span className="shrink-0 text-sm font-bold text-game-ink-soft">
                      {messages.cancellation.label}
                    </span>
                  )}
                  {f.points !== null && f.points !== undefined && (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-1 font-game text-base font-extrabold tabular-nums",
                        f.points > 0
                          ? "bg-game-win text-game-night"
                          : "bg-game-tile text-game-ink-soft",
                      )}
                    >
                      <span aria-hidden>{text.gain(f.points)}</span>
                      <span className="sr-only">{text.gainLabel(f.points)}</span>
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
