import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { ChampionshipRanking } from "@/application/championship-ranking";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";

import { ChampionshipRankingList } from "./championship-ranking";

const text = messages.championship;

/**
 * The first players of a championship game and the reader's own line, on the page of the game
 * (#2341, #2344): provisional, then the podium. Nothing while nobody is ranked.
 */
export function RankingSection({
  ranking,
  final,
  label,
  href,
  always = false,
}: {
  /** Null when it cannot be read. */
  ranking: ChampionshipRanking | null;
  final: boolean;
  label: string;
  /** The whole ranking. */
  href: string;
  /** Link to it even when every player is already here: it holds more (the leagues). */
  always?: boolean;
}) {
  if (ranking === null) {
    return (
      <p role="alert" className="font-semibold text-game-alert-text">
        {messages.errors.RANKING_UNAVAILABLE}
      </p>
    );
  }
  if (ranking.players === 0) return null;
  return (
    <section aria-labelledby="game-ranking" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2.5">
        <h2 id="game-ranking" className="font-game text-2xl leading-none font-black uppercase">
          {final ? text.podium : text.ranking}
        </h2>
        {!final && <span className="text-sm text-game-ink-soft">{text.provisional}</span>}
      </div>
      <ChampionshipRankingList lines={ranking.lines} label={label} />
      {(always || ranking.players > ranking.lines.length) && (
        <Link href={href} className={final ? GAME_ACTION_BUTTON : GAME_OUTLINE_BUTTON}>
          {text.seeRanking}
        </Link>
      )}
    </section>
  );
}
