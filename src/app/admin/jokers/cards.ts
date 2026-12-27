import type { JokerBoardCard } from "@/application/league-jokers";
import type { JokerView } from "@/components/admin/joker-board";
import { jokerArt, MANAGER_JOKER_DRAWING } from "@/components/game/joker-drawings";
import { DEFAULT_JOKER_VALUES, type JokerValues } from "@/domain/joker-values";
import type { JokerCut } from "@/domain/joker-cut";
import { isPredictionJoker, type JokerGame } from "@/domain/league-jokers";
import { isManagerJoker } from "@/domain/manager-jokers";

import { messages } from "../../messages.fr";

/** The games of the back-office tabs, by the word of their address. */
export const GAME_SLUGS = { predictions: "pronos", manager: "manager" } as const;

export const gameOfSlug = (slug: string | undefined): JokerGame | null =>
  slug === GAME_SLUGS.predictions ? "predictions" : slug === GAME_SLUGS.manager ? "manager" : null;

/** The list of a game. */
export const boardHref = (game: JokerGame) =>
  game === "manager" ? `/admin/jokers?jeu=${GAME_SLUGS.manager}` : "/admin/jokers";

/** The texts and the drawing of a joker; a kind the app does not know keeps its bare name. */
function face(game: JokerGame, joker: string, values: JokerValues) {
  if (game === "predictions" && isPredictionJoker(joker)) {
    return {
      name: messages.leagueJokers.name[joker],
      effect: messages.leagueJokers.effect(values)[joker],
      explain: messages.leagueJokers.explain(values)[joker],
      art: jokerArt(joker),
    };
  }
  if (game === "manager" && isManagerJoker(joker)) {
    return {
      name: messages.managerJokers.name[joker],
      effect: messages.managerJokers.sentence(values)[joker],
      explain: messages.managerJokers.explain(values)[joker],
      art: MANAGER_JOKER_DRAWING[joker],
    };
  }
  return { name: joker, effect: null, explain: null, art: null };
}

/** The name on the card of a joker. */
export const jokerName = (game: JokerGame, joker: string) =>
  face(game, joker, DEFAULT_JOKER_VALUES).name;

/** The jokers of a game as the back-office shows them, `explain` being the whole rule. */
export function jokerViews(
  game: JokerGame,
  board: { off: JokerBoardCard[]; on: JokerBoardCard[]; stopped: JokerBoardCard[] },
  values: JokerValues,
) {
  const { on, off, stopped } = board;
  const total = on.length + off.length + stopped.length;
  const view =
    (start: number) =>
    (
      card: JokerBoardCard,
      i: number,
    ): JokerView & { explain: string | null; cut: JokerCut | null } => ({
      joker: card.joker,
      ...face(game, card.joker, values),
      number: start + i,
      total,
      stats: card.stats,
      rare: card.rare,
      cut: card.cut,
      href: `/admin/jokers/${GAME_SLUGS[game]}/${card.joker}`,
    });
  return {
    on: on.map(view(1)),
    off: off.map(view(on.length + 1)),
    stopped: stopped.map(view(on.length + off.length + 1)),
  };
}
