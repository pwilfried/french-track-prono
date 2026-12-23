import { messages } from "@/app/messages.fr";
import type { SeasonFormat } from "@/domain/manager-league";
import { seasonRounds } from "@/domain/manager-schedule";

const text = messages.manager;

/**
 * The format of a Manager league before its launch (#2100), for every participant: « Aller
 * simple » or « Aller-retour » in gold, the players and competitions, then what it means; or the
 * competitions still missing. It may change until the mercato is launched.
 */
export function SeasonFormatCard({
  players,
  competitions,
  format,
}: {
  players: number;
  /** The competitions the season would count. */
  competitions: number;
  /** Null while the competitions are too few. */
  format: SeasonFormat | null;
}) {
  return (
    <section
      aria-label={text.formatTitle}
      className="overflow-hidden rounded-2xl bg-game-card text-game-ink ring-1 ring-game-edge"
    >
      <div className="flex flex-col gap-0.5 bg-game-gold px-3.5 py-3 text-game-night">
        <p className="font-game text-[28px] leading-none font-black break-words">
          {format ? text.formatName[format.legs] : text.formatNotYet}
        </p>
        <p className="text-sm font-bold">{text.formatPlayers(players, competitions)}</p>
      </div>
      <p className="px-3.5 py-3 text-sm">
        {format
          ? `${text.seasonPhrase(format.legs, format.duelDays, format.bonusDays)} ${text.formatMayChange}`
          : text.formatTooFew(Math.max(0, seasonRounds(players, 1) - competitions))}
      </p>
    </section>
  );
}
