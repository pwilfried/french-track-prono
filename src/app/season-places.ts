import { cache } from "react";

import { getMyRankingPlace, type MyRankingPlace } from "@/application/ranking-page";
import { playerOpeningSeason, seasonToSee } from "@/domain/season";
import { createSupabaseRankingPageRepository } from "@/infra";

import { chosenRankingSeason, competitionsOfSeason, loadCompetitions } from "./competition";
import { readOr } from "./read-or";
import { getCurrentUser, getSessionClient } from "./session";

/** The player's place in the seasons given, as a key: « 2027 », or « 2027,2026 » for the total. */
const readMyPlace = cache(async (key: string): Promise<MyRankingPlace | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const { coming, past } = await loadCompetitions();
  const seasons = key.split(",").map(Number);
  const slugs = (await competitionsOfSeason([...coming, ...past], seasons)).map((c) => c.slug);
  return readOr(
    "my season place",
    getMyRankingPlace({
      pages: createSupabaseRankingPageRepository(await getSessionClient()),
    }).execute({ competitionSlugs: slugs }),
    null,
  );
});

/**
 * The signed-in player's place in « Général » for a season, or the seasons added up (#1963),
 * read once per page render; null for a visitor, without a line, or when it cannot be read.
 */
export const myPlaceIn = (seasons: readonly number[]) => readMyPlace(seasons.join(","));

const hasPoints = (place: MyRankingPlace | null) => place !== null && place.points > 0;

/** The seasons, among those given, where the signed-in player has points. */
export async function mySeasonsWithPoints(seasons: readonly number[]): Promise<number[]> {
  const places = await Promise.all(seasons.map((s) => myPlaceIn([s])));
  return seasons.filter((_, i) => hasPoints(places[i]!));
}

/**
 * The season « Général » and the profile show a player (#1963): `chosenRankingSeason`, except
 * that, with no season in the address, it opens on the only season where the player has points.
 * The newest season is read first: the other ones only when the player has no point in it.
 */
export async function playerRankingSeason(
  competitions: { endsOn: string; withResults: number }[],
  asked: string | undefined,
): ReturnType<typeof chosenRankingSeason> {
  const choice = await chosenRankingSeason(competitions, asked, { cumulative: true });
  const seasons = choice.offered.map((o) => o.season);
  if (choice.asked !== undefined || seasons.length < 2 || !(await getCurrentUser())) return choice;
  if (hasPoints(await myPlaceIn([choice.season]))) return choice;
  const opening = playerOpeningSeason(seasons, await mySeasonsWithPoints(seasons));
  return opening === choice.season ? choice : { ...choice, season: opening, added: [opening] };
}

/**
 * The season to propose to a player who has no line in the one shown (#1963): the newest other
 * season where they have points, with their place there; null when there is none.
 */
export async function mySeasonElsewhere(
  shown: number,
  seasons: number[],
): Promise<{ season: number; place: MyRankingPlace } | null> {
  const season = seasonToSee(shown, seasons, await mySeasonsWithPoints(seasons));
  if (season === null) return null;
  const place = await myPlaceIn([season]);
  return place ? { season, place } : null;
}
