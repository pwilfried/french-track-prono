import { gameFigures, rulesFromScale, type FunFact } from "@/domain/fun-facts";
import { jokerValuesOf } from "@/domain/joker-values";
import type { PredictionJoker } from "@/domain/league-jokers";

import { messages } from "./messages.fr";

/**
 * The « Le saviez-vous ? » facts about the game (#766): their figures come from scoring the
 * podiums with the scale the admin set (src/domain/scoring.ts), so they never drift from it.
 * Only the jokers in play are told (see jokers-in-play.ts).
 */
export function gameFunFacts(
  scale: Record<string, number>,
  jokers: readonly PredictionJoker[],
): FunFact[] {
  const figures = gameFigures(rulesFromScale(scale));
  const values = jokerValuesOf(scale);
  const withJoker = (joker: "double" | "all_or_nothing") =>
    jokers.includes(joker) ? Math.round(figures.perfectPodium * values[joker]) : null;
  const facts = messages.funFacts.game({
    ...figures,
    double: withJoker("double"),
    allOrNothing: withJoker("all_or_nothing"),
  });
  return facts.map((fact) => ({
    ...fact,
    tag: "predictions",
    competitionSlug: null,
    discipline: null,
    startsOn: null,
    endsOn: null,
  }));
}
