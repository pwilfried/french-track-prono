import { listJokerChoices } from "@/application/league-jokers";
import { UseCaseError } from "@/application/errors";
import { isPredictionJoker, PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";

import { publicJokers } from "./public-data";

/** The league jokers the rules explain: the ones turned on; all when they cannot be read. */
export async function loadJokersInPlay(): Promise<readonly PredictionJoker[]> {
  try {
    const { available } = await listJokerChoices({ jokers: publicJokers() }).execute({
      game: "predictions",
      now: new Date(),
    });
    return available.filter(isPredictionJoker);
  } catch (error) {
    if (error instanceof UseCaseError) return PREDICTION_JOKERS;
    throw error;
  }
}
