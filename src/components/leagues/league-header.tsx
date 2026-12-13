import Link from "next/link";

import { messages } from "@/app/messages.fr";

const text = messages.leagues.page;

/**
 * The head of a league page (#1447, game direction): back link, « Ligue privée · 7 joueurs », the
 * name in big condensed capitals, then three tiles: my place (red), my points, the podiums left to
 * do here (gold, opens « Pronos »). Names are plain text, never HTML.
 */
export function LeagueHeader({
  name,
  isPublic,
  players,
  createdBy = null,
  rank,
  points,
  toPlay,
  toPlayHref,
  back,
}: {
  name: string;
  isPublic: boolean;
  players: number;
  /** « créée par toi », « créée par Anna »; null: unknown. */
  createdBy?: string | null;
  /** My place in the league; null while I am not ranked. */
  rank: number | null;
  points: number;
  toPlay: number;
  toPlayHref: string;
  back: { href: string; label: string };
}) {
  return (
    <header className="flex flex-col gap-3 px-4 pt-3">
      <Link
        href={back.href}
        className="inline-flex min-h-11 items-center self-start font-semibold text-game-ink-soft focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
      >
        ‹ {back.label}
      </Link>
      <div>
        <p className="text-sm text-game-ink-soft">{text.overline(isPublic, players, createdBy)}</p>
        <h1 className="font-game text-4xl leading-[0.95] font-black break-words uppercase [overflow-wrap:anywhere]">
          {name}
        </h1>
      </div>
      <ul aria-label={text.tilesLabel} className="grid grid-cols-3 gap-2">
        <li className="flex min-h-20 flex-col justify-between rounded-2xl bg-game-action p-3 text-white">
          <span className="text-xs font-bold">{text.place}</span>
          <span className="font-game text-3xl leading-none font-black tabular-nums">
            <span aria-hidden>
              {rank === null ? (
                text.placeNone
              ) : (
                <>
                  {rank}
                  <span className="text-lg">{rank === 1 ? "er" : "e"}</span>
                </>
              )}
            </span>
            <span className="sr-only">{text.placeLabel(rank, players)}</span>
          </span>
        </li>
        <li className="flex min-h-20 flex-col justify-between rounded-2xl bg-game-card p-3">
          <span className="text-xs font-bold text-game-ink-soft">{text.points}</span>
          <span className="font-game text-3xl leading-none font-black tabular-nums">
            <span aria-hidden>{points}</span>
            <span className="sr-only">{text.pointsLabel(points)}</span>
          </span>
        </li>
        <li className="flex">
          <Link
            href={toPlayHref}
            aria-label={text.toPlayLabel(toPlay)}
            className="flex min-h-20 w-full flex-col justify-between rounded-2xl border border-game-gold-stroke/60 bg-game-gold/10 p-3 text-game-gold-text focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
          >
            <span className="text-xs font-bold">{text.toPlay}</span>
            <span className="font-game text-3xl leading-none font-black tabular-nums">
              {toPlay}
              <span aria-hidden className="ml-1 text-lg">
                →
              </span>
            </span>
          </Link>
        </li>
      </ul>
    </header>
  );
}
