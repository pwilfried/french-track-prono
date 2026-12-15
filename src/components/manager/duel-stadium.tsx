import { messages } from "@/app/messages.fr";
import type { DuelCard } from "@/application/manager-duel";
import type { LineupPlace } from "@/domain/manager-lineup";
import { cn } from "@/lib/utils";

import { EmptySpot, FlipCard, PlacedSpot, StadiumMap } from "./stadium";

const text = messages.managerDuel;
const score = messages.managerChampionship.score;

export type DuelStadiumSide = {
  pseudo: string;
  linedUp: boolean;
  /** The side's score of the head-to-head; null until the competition is scored. */
  score?: number | null;
  /** One per place: null for an empty one. */
  cards: (DuelCard | null)[];
};

/** Whether the card of a place beats the card on the same place of the other stadium. */
function wins(card: DuelCard | null | undefined, other: DuelCard | null | undefined): boolean {
  return card?.points != null && other?.points != null && card.points > other.points;
}

function Title({ title, value, leads }: { title: string; value: string; leads: boolean }) {
  return (
    <h2 className="flex items-baseline justify-between gap-3 font-game text-2xl font-black uppercase leading-tight text-nuit dark:text-foreground">
      <span className="min-w-0 break-words">{title}</span>
      <span className={cn("font-game tabular-nums", leads && "text-game-win-text")}>{value}</span>
    </h2>
  );
}

function Stadium({
  side,
  other,
  places,
}: {
  side: DuelStadiumSide;
  other: DuelStadiumSide;
  places: LineupPlace[];
}) {
  if (!side.linedUp) {
    return (
      <p className="rounded-xl bg-muted p-3 text-center text-sm font-semibold">
        {text.noLineup(side.pseudo)}
      </p>
    );
  }
  const spots = places.map((place, i) => {
    const card = side.cards[i];
    const label = messages.lineup.place[place];
    return card ? (
      <FlipCard>
        <PlacedSpot
          athlete={card}
          points={card.points}
          won={other.linedUp && wins(card, other.cards[i])}
          note={card.replaced ? text.replacedMark[card.replaced.reason] : undefined}
          label={[
            messages.team.scoredCardLabel(card.name, card.discipline, card.points, card.bonus),
            other.linedUp && wins(card, other.cards[i]) && text.wonLabel,
            card.replaced && text.replacedLabel(card.replaced.starterName),
          ]
            .filter(Boolean)
            .join(", ")}
        />
      </FlipCard>
    ) : (
      <EmptySpot label={label} fillable={false}>
        <span className="sr-only">{messages.lineup.emptyPlace(label)}</span>
      </EmptySpot>
    );
  });
  return <StadiumMap label={text.sideOf(side.pseudo)} places={places} spots={spots} />;
}

/**
 * « Confrontation stade contre stade » (#605, #775), as in the validated mock-up: the opponent's
 * stadium at the top, the player's below (« Mon stade »), and between them the two scores in
 * big Barlow figures on the tartan, a finish line between them, the leading one in green (#1484). Both stadiums have the same places as the lineup: races on gold
 * cards, field events on white ones, each with the athlete's points or « à venir »; a
 * thick frame for the card that wins the duel of its place; « R » (a starter without a mark) or
 * « T » (tactical) on the card of a substitute who counted for the place (#1036).
 */
export function DuelStadium({
  places,
  top,
  bottom,
  mine = false,
  divisor = 10,
}: {
  places: LineupPlace[];
  top: DuelStadiumSide;
  bottom: DuelStadiumSide;
  /** The player plays it: the bottom stadium is « Mon stade ». */
  mine?: boolean;
  /** The table points are divided by it (the league rules, #1031). */
  divisor?: number;
}) {
  const topScore = top.score ?? null;
  const bottomScore = bottom.score ?? null;
  const leads = (a: number | null, b: number | null) => a !== null && b !== null && a > b;
  return (
    <section aria-label={text.stadium} className="flex flex-col gap-3">
      <Title title={text.stadiumOf(top.pseudo)} value={score(topScore)} leads={false} />
      <Stadium side={top} other={bottom} places={places} />
      <div
        aria-hidden
        className="relative -mx-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 bg-game-tartan px-4 py-4 text-center text-white"
      >
        <span
          className={cn(
            "border-b-4 border-transparent font-game text-6xl font-black leading-none tabular-nums",
            leads(topScore, bottomScore) && "border-game-win",
          )}
        >
          {score(topScore)}
        </span>
        <span className="h-full min-h-16 w-2 bg-[repeating-conic-gradient(var(--game-finish)_0_25%,white_0_50%)] bg-[length:8px_8px]" />
        <span
          className={cn(
            "border-b-4 border-transparent font-game text-6xl font-black leading-none tabular-nums",
            leads(bottomScore, topScore) && "border-game-win",
          )}
        >
          {score(bottomScore)}
        </span>
      </div>
      <Stadium side={bottom} other={top} places={places} />
      <Title
        title={mine ? text.myStadium : text.stadiumOf(bottom.pseudo)}
        value={score(bottomScore)}
        leads={leads(bottomScore, topScore)}
      />
      <p className="text-sm text-muted-foreground">{text.legend(divisor)}</p>
    </section>
  );
}
