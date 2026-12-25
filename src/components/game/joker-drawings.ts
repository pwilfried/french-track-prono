import { PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";
import type { ManagerJoker } from "@/domain/manager-jokers";

import { JOKER_ARTS, type JokerArtKind } from "./joker-art";

/** The drawing of each prediction joker (docs/DESIGN.md, game direction): each of the nine has one. */
export function jokerArt(joker: PredictionJoker): JokerArtKind {
  return JOKER_ARTS[PREDICTION_JOKERS.indexOf(joker)];
}

/** The drawing of each Manager joker (boards/1480 « MJoker »): one object per card. */
export const MANAGER_JOKER_DRAWING: Record<ManagerJoker, JokerArtKind> = {
  captain: "armband",
  false_start: "false_start",
  extended_bench: "bench",
  coaching: "board",
  home_advantage: "stand",
  personal_best: "stopwatch",
  scout: "binoculars",
  express_transfer: "jersey",
};
