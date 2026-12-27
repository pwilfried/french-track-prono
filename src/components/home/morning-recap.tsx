import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import type { Animal as AnimalName } from "@/domain/band";
import type { EveningCard } from "@/domain/evening-card";

import { homeCard } from "./home-styles";
import { ShareEvening } from "./share-evening";

const text = messages.morningRecap;

/** Where the player in front stands on the track, and how far the player is behind at most. */
const FRONT = 90;
const MIN_DISTANCE = 12;
const MAX_DISTANCE = 50;
/** Points between the two from which the distance stops growing. */
const FAR_GAP = 30;

/** Where the player stands on the mini race: the player in front, then the player (#2318). */
export function raceMarks(gap: number | null): { me: number; ahead: number | null } {
  if (gap === null) return { me: FRONT, ahead: null };
  const distance =
    MIN_DISTANCE + (Math.min(Math.max(gap, 0), FAR_GAP) / FAR_GAP) * (MAX_DISTANCE - MIN_DISTANCE);
  return { me: FRONT - distance, ahead: FRONT };
}

/** The mini race on the tartan: the player in gold, the player in front in white. */
function MiniRace({ rank, gap }: { rank: number; gap: number | null }) {
  const { me, ahead } = raceMarks(gap);
  return (
    <div
      role="img"
      aria-label={text.raceLabel}
      data-testid="morning-recap-race"
      className="relative mt-2.5 h-[34px] overflow-hidden rounded-md bg-game-tartan"
      style={{
        backgroundImage:
          "repeating-linear-gradient(180deg, transparent 0 16px, var(--game-lane) 16px 17px, transparent 17px 34px)",
      }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 right-0 w-2.5"
        style={{
          backgroundImage:
            "repeating-conic-gradient(var(--game-finish) 0 25%, var(--game-lane) 0 50%)",
          backgroundSize: "10px 10px",
        }}
      />
      {ahead !== null ? (
        <span
          aria-hidden="true"
          className="absolute top-1 h-2.5 w-[26px] rounded-sm bg-game-lane"
          style={{ left: `${ahead - 8}%` }}
        />
      ) : null}
      <span
        aria-hidden="true"
        data-testid="morning-recap-me"
        className="absolute top-5 flex h-3 min-w-[26px] items-center justify-center rounded-sm bg-game-gold px-1 font-game text-[9px] leading-none font-black text-game-night"
        style={{ left: `${me - 8}%` }}
      >
        {rank}
      </span>
    </div>
  );
}

/**
 * « Hier soir » (#805, mock-up « Jeu » of boards/805): the card at the top of the home page the
 * morning after an evening the player played: the points won in a green pill, the place won with
 * the mini race and the gap to the player in front, the best shot with its animal. Only the
 * player's own figures, and the pseudo and gap of the player in front from a league they belong
 * to; nothing of that reaches the card to share (#1353).
 */
export function MorningRecap({ card, animal }: { card: EveningCard; animal: AnimalName }) {
  const best = card.best;
  const place = card.place;
  return (
    <section aria-labelledby="morning-recap-title" className={`${homeCard} flex flex-col gap-3`}>
      <div className="flex items-start gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-game-ink-soft">{text.kicker(card.competition)}</p>
          <h2
            id="morning-recap-title"
            className="mt-1 font-game text-4xl leading-[0.92] font-black uppercase"
          >
            {text.youWon}
          </h2>
        </div>
        <span
          data-testid="morning-recap-points"
          className="shrink-0 rounded-2xl bg-game-win px-3 py-0.5 font-game text-[40px] leading-[1.1] font-black text-game-night tabular-nums"
        >
          {card.total > 0 ? text.points(card.total) : text.zero}
        </span>
      </div>
      {place ? (
        <div className="rounded-xl bg-game-tile px-3 py-2.5">
          <p className="text-sm font-semibold break-words">
            {text.place(place.rank, place.league, place.rankBefore)}
          </p>
          {/* The race and the player in front are a league's: none in « Général » (#2319). */}
          {place.league !== null ? (
            <MiniRace rank={place.rank} gap={place.ahead ? place.ahead.gap : null} />
          ) : null}
          {place.ahead ? (
            <p data-testid="morning-recap-ahead" className="mt-1.5 text-sm text-game-ink-soft">
              {text.ahead(place.ahead.pseudo, place.ahead.gap)}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="flex items-center gap-2.5">
        <Animal kind={animal} />
        <p className="min-w-0 flex-1 text-sm break-words">
          {best ? (
            <>
              <span className="block text-xs text-game-ink-soft">{text.bestShot}</span>
              <strong>
                {messages.eveningCard.best(
                  messages.events.name(best.discipline, best.gender),
                  best.points,
                  best.perfect,
                  best.joker === "double",
                )}
              </strong>
            </>
          ) : (
            messages.eveningCard.noBest
          )}
        </p>
      </div>
      <div className="flex gap-2">
        <div className="flex-1">
          <ShareEvening />
        </div>
        <Link href="/mes-points" className={`${GAME_OUTLINE_BUTTON} flex-1`}>
          {text.detail}
        </Link>
      </div>
    </section>
  );
}
