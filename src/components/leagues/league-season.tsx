import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { PAGE_TITLE } from "@/components/game/section-title";

const text = messages.leagues.seasons;

const MEDALS = [
  "bg-game-medal-gold text-game-night",
  "bg-game-medal-silver text-game-night",
  "bg-game-medal-bronze text-game-night",
];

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
      className="flex flex-col gap-2 rounded-3xl border-2 border-game-gold bg-game-card p-4"
    >
      <h2 className={`${PAGE_TITLE} text-2xl`}>{text.finalPodium(season)}</h2>
      <ol className="flex flex-col gap-1.5">
        {top.map((r) => (
          <li key={r.userId} className="flex min-h-11 items-center gap-3">
            <span
              aria-hidden
              className={`grid size-8 shrink-0 place-items-center rounded-full font-game text-lg font-black ${MEDALS[r.rank - 1]}`}
            >
              {r.rank}
            </span>
            <span className="min-w-0 flex-1 break-words font-bold">{r.pseudo}</span>
            <span className="font-game text-lg font-black tabular-nums">
              {text.points(r.points)}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-game-ink-soft">{text.frozen}</p>
    </section>
  );
}

/** « Ligue terminée » (#1201): read only, with my place when I am in the ranking. */
export function ClosedBanner({ mine }: { mine: { rank: number; points: number } | null }) {
  return (
    <section
      role="status"
      className="flex items-center gap-3 rounded-2xl bg-game-nav p-4 text-sm text-game-ink-soft"
    >
      <span
        aria-hidden
        className="size-11 shrink-0 rounded-md border border-game-edge bg-[conic-gradient(var(--game-finish)_25%,#fff_0_50%,var(--game-finish)_0_75%,#fff_0)] bg-[length:12px_12px]"
      />
      <p className="min-w-0">
        <strong className="block font-game text-xl leading-none font-black uppercase text-game-ink">
          {text.closedBanner}
        </strong>
        {mine ? text.closedMine(mine.rank, mine.points) : text.closedReadOnly}
      </p>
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
    <section className="flex flex-col gap-2 rounded-3xl bg-game-card p-4 text-game-ink-soft ring-1 ring-game-edge">
      {isOwner ? (
        <>
          <strong className={`${PAGE_TITLE} text-2xl text-game-ink`}>
            {text.newSeasonTitle(nextSeason)}
          </strong>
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
