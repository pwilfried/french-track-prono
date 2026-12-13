import Link from "next/link";

import type { MySeason } from "@/application/manager-home";
import type { ManagerLeague } from "@/application/manager-leagues";
import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { ChevronRight } from "@/components/game/icons";
import { countdown, splitDuration } from "@/domain/countdown";

const text = messages.managerLeagueCard;

/** « Mercato, tour 2 », « Saison, journée 3 sur 12 »… where the season of the league stands. */
export function managerPhase(season: MySeason): string {
  if (season.step === "champion") return text.phase.over;
  if (season.mercato) return text.phase.mercato(season.mercato.round);
  if (season.round) return text.phase.season(season.round.current, season.round.total);
  return text.phase.waiting;
}

/** The next deadline of the player: the end of the bidding round, or the lineup lock. */
function deadline(season: MySeason, now: Date): string | null {
  const at = season.mercato?.endsAt ?? season.lineup?.lockAt;
  if (!at) return null;
  const left = countdown(now, at);
  if (left.phase !== "open") return null;
  const duration = messages.countdown.duration(splitDuration(left.remainingSeconds));
  return season.mercato ? text.roundEnds(duration) : text.lineupLocks(duration);
}

export type ManagerLeagueCardProps = {
  league: ManagerLeague;
  /** Null when the season could not be read: the card still leads to the league. */
  season: MySeason | null;
  /** For the time left before the next deadline. */
  now: Date;
};

/**
 * One of the player's Manager leagues in the Manager tab (#774, board « 1, Accueil Manager »):
 * its name, its phase, the player's place, the next deadline and what waits for the player. The
 * whole card leads to the league.
 */
export function ManagerLeagueCard({ league, season, now }: ManagerLeagueCardProps) {
  const cue =
    season?.step === "mercato" || season?.step === "lineup" ? text.cue[season.step] : null;
  const due = season && deadline(season, now);
  const metaId = `league-${league.id}-meta`;
  const cueId = `league-${league.id}-cue`;
  const dueId = `league-${league.id}-due`;
  const rank = season?.standing?.rank;
  return (
    <Link
      href={`/manager/${league.id}`}
      aria-label={league.name}
      aria-describedby={[metaId, cue && cueId, due && dueId].filter(Boolean).join(" ")}
      className="flex min-h-16 flex-col overflow-hidden rounded-card bg-game-card text-game-ink ring-1 ring-game-line focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
    >
      <span className="flex items-center gap-3 px-3.5 pt-3.5 pb-2.5">
        {rank !== undefined && (
          <Bib number={String(rank)} tone={rank === 1 ? "gold" : "plain"} size="md" />
        )}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-game text-[22px] leading-none font-extrabold break-words uppercase">
            {league.name}
          </span>
          <span id={metaId} className="flex flex-col text-sm text-game-ink-soft">
            {season && (
              <span className="font-semibold break-words text-game-ink">
                {[
                  managerPhase(season),
                  ...(season.standing ? [text.place(season.standing.rank)] : []),
                ].join(", ")}
              </span>
            )}
            <span>
              {messages.manager.participantsCount(league.memberCount, league.target)},{" "}
              {league.isPublic ? messages.manager.publicBadge : messages.manager.privateBadge}
            </span>
          </span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-game-ink-soft" />
      </span>
      {(cue || due) && (
        <span className="flex items-center justify-between gap-2 border-t border-game-line bg-game-action/15 px-3.5 py-2.5 text-sm">
          {cue && (
            <span id={cueId} className="font-semibold break-words">
              {cue}
            </span>
          )}
          {due && (
            <span id={dueId} className="min-w-0 text-right break-words text-game-ink-soft">
              {due}
            </span>
          )}
        </span>
      )}
    </Link>
  );
}
