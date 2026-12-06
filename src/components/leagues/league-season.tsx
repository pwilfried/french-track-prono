import Link from "next/link";
import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

const text = messages.leagues.seasons;

export type SeasonChip = {
  /** « 2026-27 » */
  name: string;
  href: string;
  active: boolean;
  state: "current" | "finished" | "past";
};

/**
 * The season picker of a league with more than one season (#1201): chips that scroll sideways,
 * the current season first; the active one filled, the others outlined. Nothing for one season.
 */
export function SeasonPicker({ seasons }: { seasons: SeasonChip[] }) {
  if (seasons.length < 2) return null;
  return (
    <nav aria-label={text.pickerLabel} className="flex flex-col gap-1.5">
      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {text.label}
      </span>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4">
        {seasons.map((s) => (
          <Link
            key={s.name}
            href={s.href}
            aria-current={s.active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold",
              s.active
                ? "bg-brand text-brand-foreground dark:bg-secondary dark:text-secondary-foreground"
                : "border border-border bg-background text-foreground",
            )}
          >
            {text.chip(s.name, s.state)}
          </Link>
        ))}
      </div>
    </nav>
  );
}

const MEDALS = ["🥇", "🥈", "🥉"];

/** The final podium of a season frozen (#1201): the first three, with « Classement figé ». */
export function FinalPodium({
  season,
  rows,
}: {
  season: string;
  rows: { userId: string; pseudo: string; points: number; rank: number }[];
}) {
  const top = rows.filter((r) => r.rank <= 3);
  if (top.length === 0) return null;
  return (
    <section
      aria-label={text.finalPodium(season)}
      className="flex flex-col gap-2 rounded-card border-2 border-secondary bg-card p-4"
    >
      <h2 className="font-extrabold">{text.finalPodium(season)}</h2>
      <ol className="flex flex-col gap-1.5">
        {top.map((r) => (
          <li key={r.userId} className="flex min-h-11 items-center gap-3">
            <span aria-hidden className="text-xl">
              {MEDALS[r.rank - 1]}
            </span>
            <span className="min-w-0 flex-1 break-words font-bold">{r.pseudo}</span>
            <span className="font-mono text-sm tabular-nums">{text.points(r.points)}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">{text.frozen}</p>
    </section>
  );
}

/** « Ligue terminée » (#1201): read only, with my place when I am in the ranking. */
export function ClosedBanner({ mine }: { mine: { rank: number; points: number } | null }) {
  return (
    <section
      role="status"
      className="flex flex-col gap-1 rounded-card border border-secondary bg-secondary/20 p-4 text-sm"
    >
      <strong className="text-foreground">{text.closedBanner}</strong>
      {mine ? text.closedMine(mine.rank, mine.points) : text.closedReadOnly}
    </section>
  );
}

/**
 * After the end of a season, with no competition of the next one (#1201): the creator is asked to
 * add one; a member is told the next season has not started.
 */
export function NewSeasonCard({
  nextSeason,
  finishedSeason,
  isOwner,
  myRank,
  children,
}: {
  nextSeason: string;
  finishedSeason: string;
  isOwner: boolean;
  myRank: number | null;
  /** The creator's form to add a competition. */
  children?: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 rounded-card border-2 border-dashed border-border p-4 text-sm">
      {isOwner ? (
        <>
          <strong className="text-foreground">{text.newSeasonTitle(nextSeason)}</strong>
          <p>{text.newSeasonOwner}</p>
          {children}
        </>
      ) : (
        <p>
          {myRank !== null && <>{text.finishedMine(finishedSeason, myRank)} </>}
          {text.newSeasonMember}
        </p>
      )}
    </section>
  );
}
