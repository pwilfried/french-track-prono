import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { SECTION_TITLE } from "@/components/game/section-title";
import { FranceSinglet } from "@/components/national-team/france-singlet";
import type { ChampionshipHomeCard, HomeGame, HomeGameLine } from "@/domain/championship-home";
import { countdown, splitDuration } from "@/domain/countdown";

const text = messages.playerHome.championship;

const PATHS: Record<HomeGame, string> = { nationalTeam: "selection", pentathlon: "pentathlon" };

/** The singlet of « Ma sélection », the fox of the pentathlon (boards/2098). */
function GameMark({ game }: { game: HomeGame }) {
  return game === "nationalTeam" ? (
    <span
      aria-hidden="true"
      className="grid h-13 w-[46px] shrink-0 place-items-center rounded-[10px] bg-game-tartan"
    >
      <FranceSinglet size={38} />
    </span>
  ) : (
    <span aria-hidden="true" className="grid w-[46px] shrink-0 place-items-center">
      <Animal kind="renard" className="size-[46px]" />
    </span>
  );
}

/** What a line says: its title and detail, then the figure on the right with its caption. */
function words(line: HomeGameLine, now: Date) {
  if (line.kind === "todo") {
    const left = countdown(now, line.lockAt);
    return {
      title: text.toDo[line.game],
      detail: text.done[line.game](line.done, line.size),
      figure: text.timeLeft(splitDuration(left.phase === "open" ? left.remainingSeconds : 0)),
      caption: text.beforeLock,
    };
  }
  if (line.kind === "announced") {
    return {
      title: text.going(line.going, line.picked),
      detail: text.announced(line.points),
      figure: text.place(line.rank),
      caption: text.outOf(line.players),
    };
  }
  return {
    title: text.names[line.game],
    detail: text.standing(line.rank, line.players),
    figure: text.points(line.points),
    caption: text.unit(line.points),
  };
}

/**
 * The games of a championship on the home (#2345, boards/2098 overviews 11 to 14): one card under
 * the name of the championship, one line per game, each opening its page.
 */
export function ChampionshipCard({ card, now }: { card: ChampionshipHomeCard; now: Date }) {
  return (
    <section aria-labelledby="home-championship" className="flex flex-col gap-2">
      <h2 id="home-championship" className={`${SECTION_TITLE} break-words`}>
        {card.name}
      </h2>
      <ul className="divide-y divide-game-line overflow-hidden rounded-card bg-game-card text-game-ink ring-1 ring-game-line">
        {card.lines.map((line) => {
          const { title, detail, figure, caption } = words(line, now);
          return (
            <li key={line.game}>
              <Link
                href={`/competitions/${card.slug}/${PATHS[line.game]}`}
                className="flex min-h-19 items-center gap-3 px-3.5 py-2.5 focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none focus-visible:ring-inset"
              >
                <GameMark game={line.game} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="leading-tight font-bold break-words">{title}</span>
                  <span className="text-sm break-words text-game-ink-soft">{detail}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  <span
                    className={`font-game text-2xl leading-none font-black whitespace-nowrap ${
                      line.kind === "final" ? "text-game-gold-text" : ""
                    }`}
                  >
                    {figure}
                  </span>
                  <span className="text-xs text-game-ink-soft">{caption}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
