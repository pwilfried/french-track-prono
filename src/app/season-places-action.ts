"use server";

import type { SeasonPlaces } from "@/components/leaderboard/season-picker";
import { ALL_SEASONS } from "@/domain/season";

import { chosenRankingSeason, loadCompetitions } from "./competition";
import { myPlaceIn } from "./season-places";
import { getCurrentUser } from "./session";

/**
 * The player's rank and points in each season of « Général », and in the total of all seasons
 * (#1963), read when they open the season sheet: never for every page shown. Their own line only.
 */
export async function mySeasonPlacesAction(): Promise<SeasonPlaces> {
  if (!(await getCurrentUser())) return {};
  const { coming, past } = await loadCompetitions();
  const { offered } = await chosenRankingSeason([...coming, ...past], undefined);
  const seasons = offered.map((o) => o.season);
  const entries = await Promise.all([
    ...seasons.map(async (s) => [String(s), await myPlaceIn([s])] as const),
    ...(seasons.length > 1
      ? [(async () => [ALL_SEASONS, await myPlaceIn(seasons)] as const)()]
      : []),
  ]);
  return Object.fromEntries(entries);
}
