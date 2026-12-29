import type { Bib } from "./bib";
import { competitionDay, daysBetween } from "./competition";
import type { EventGender } from "./event";
import type { PredictionJoker } from "./league-jokers";

/** How many rows the LED board of the evening card shows at most (#1353). */
export const BOARD_ROWS = 5;

/** One final of the evening, as the player scored it (jokers counted in the league shown). */
export type EveningFinal = {
  eventId: string;
  discipline: string;
  gender: EventGender;
  points: number;
  /** The joker the player played on it in the league shown; null when none. */
  joker: PredictionJoker | null;
  perfect: boolean;
};

/** Where the player stands after the evening, in the league shown or in « Général ». */
export type EveningPlace = {
  /** Null: « Général », when no league of the player counts the evening (#2319). */
  league: string | null;
  rank: number;
  /** The rank before the evening; null when not ranked then. */
  rankBefore: number | null;
  /**
   * The player just ahead in that league and the points between them; null when first. Another
   * player's pseudo: only the home recap reads it (#2318), never the card to share (#1353).
   */
  ahead: { pseudo: string; gap: number } | null;
};

/**
 * « Ma soirée » (#1353): what the evening story card shows. The player's own figures only, never
 * another player's pseudo, nor the e-mail or the name.
 */
export type EveningCard = {
  /** The competition day (YYYY-MM-DD, the night until 6 am in it): to tell whether it is over. */
  evening: string;
  /** The date to write, YYYY-MM-DD: the true Paris date of its first final (#3054). */
  day: string;
  /** The name of the competition of the evening; null when unknown. */
  competition: string | null;
  pseudo: string;
  bib: Bib;
  total: number;
  /** Null when neither a league nor « Général » ranks the player. */
  place: EveningPlace | null;
  board: { finals: EveningFinal[]; others: number };
  /** The final that made the most points; null on an evening at zero. */
  best: EveningFinal | null;
};

/**
 * The LED board (#1353): the finals that scored first, the best first, then those at 0 in their
 * order. Five rows at most: past five, the last row says how many other finals there were.
 */
export function eveningBoard(finals: EveningFinal[]): EveningCard["board"] {
  const sorted = finals
    .map((f, i) => ({ f, i }))
    .sort((a, b) => b.f.points - a.f.points || a.i - b.i)
    .map(({ f }) => f);
  if (sorted.length <= BOARD_ROWS) return { finals: sorted, others: 0 };
  const shown = sorted.slice(0, BOARD_ROWS - 1);
  return { finals: shown, others: sorted.length - shown.length };
}

/**
 * The evening the card is offered for: the last competition day, up to today, with a prediction
 * of the player scored, while it is tonight or last night (« le matin après une soirée »). Null
 * after an evening without any prediction, or later.
 */
export function eveningCardDay(lines: { eventStartsAt: string }[], today: string): string | null {
  let last: string | null = null;
  for (const l of lines) {
    if (l.eventStartsAt === "") continue;
    const day = competitionDay(l.eventStartsAt);
    if (day <= today && (last === null || day > last)) last = day;
  }
  return last !== null && daysBetween(last, today) <= 1 ? last : null;
}

/** The card as it leaves the home for the story image: no other player's pseudo (#1353, #2318). */
export function cardToShare(card: EveningCard): EveningCard {
  return { ...card, place: card.place ? { ...card.place, ahead: null } : null };
}

/** The card of the evening; null without any final predicted, so nothing is offered. */
export function eveningCardOf(input: {
  evening: string;
  day: string;
  competition: string | null;
  pseudo: string;
  bib: Bib;
  finals: EveningFinal[];
  place: EveningPlace | null;
}): EveningCard | null {
  if (input.finals.length === 0) return null;
  const board = eveningBoard(input.finals);
  const top = board.finals[0];
  return {
    evening: input.evening,
    day: input.day,
    competition: input.competition,
    pseudo: input.pseudo,
    bib: { number: input.bib.number, color: input.bib.color },
    total: input.finals.reduce((sum, f) => sum + f.points, 0),
    place: input.place
      ? {
          league: input.place.league,
          rank: input.place.rank,
          rankBefore: input.place.rankBefore,
          ahead: input.place.ahead ? { ...input.place.ahead } : null,
        }
      : null,
    board,
    best: top && top.points > 0 ? top : null,
  };
}

/** The competitions an evening card can come from: those under way today or last night. */
export function eveningCompetitions<T extends { startsOn: string; endsOn: string }>(
  competitions: T[],
  today: string,
): T[] {
  return competitions.filter((c) => c.startsOn <= today && daysBetween(c.endsOn, today) <= 1);
}
