import Link from "next/link";
import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { PAGE_TITLE } from "@/components/game/section-title";
import { leagueAddChoice } from "@/domain/league";

/**
 * « Compétitions de la ligue »: the competitions it counts, then, for its creator, the form to add
 * a coming one (given as children). One message only when there is nothing to add (#550).
 */
export function LeagueCompetitions({
  competitions,
  addableCount,
  isOwner,
  children,
}: {
  competitions: { slug: string; name: string }[];
  /** How many coming competitions the creator could still add. */
  addableCount: number;
  isOwner: boolean;
  /** The add form, shown to the creator while there is something to add. */
  children?: ReactNode;
}) {
  const choice = leagueAddChoice({ counted: competitions.length, addable: addableCount });
  const empty = !isOwner
    ? messages.leagues.noCompetitionMember
    : choice === "nothing-coming"
      ? messages.leagues.noComingCompetition
      : messages.leagues.noCompetition;
  return (
    <section aria-labelledby="league-competitions" className="flex flex-col gap-2">
      <h2 id="league-competitions" className={`${PAGE_TITLE} text-2xl`}>
        {messages.leagues.competitionsTitle}
      </h2>
      {competitions.length === 0 ? (
        <p className="rounded-2xl bg-game-card p-4 text-sm text-game-ink-soft">{empty}</p>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-2xl bg-game-card ring-1 ring-game-edge">
          {competitions.map((c) => (
            <li key={c.slug} className="min-w-0 border-b border-game-edge last:border-b-0">
              <Link
                href={`/competitions/${c.slug}`}
                className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 font-bold break-words text-game-ink focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
              >
                <span className="min-w-0">{c.name}</span>
                <span aria-hidden className="text-game-ink-soft">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {isOwner && choice === "choices" && children}
      {isOwner && choice === "all-added" && (
        <p className="text-sm text-game-ink-soft">{messages.leagues.nothingToAdd}</p>
      )}
    </section>
  );
}
