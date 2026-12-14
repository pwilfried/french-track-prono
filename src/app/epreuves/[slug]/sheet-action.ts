"use server";

import { UseCaseError } from "@/application/errors";
import { getEvent } from "@/application/get-event";
import { getLeagueEventResult, leagueSheet } from "@/application/league-event-result";
import { listMyLeagues } from "@/application/leagues";
import type { LeagueSheetView } from "@/components/final-result/league-rows";
import { pickHits } from "@/domain/prediction-history";
import {
  createSupabaseLeagueJokerRepository,
  createSupabaseLeagueRepository,
  createSupabaseRevealRepository,
} from "@/infra";

import { publicEventReader } from "../../public-data";
import { playerRanking } from "../../player-ranking";
import { getCurrentUser, getSessionClient } from "../../session";
import { nameOfAthlete } from "./final-result-names";

/**
 * The sheet of one of my leagues on a final (#1453), read when it opens: its favourite, its
 * perfect podiums and its podiums best first. Only for a member of the league and after the lock:
 * the reveal and the members are read with the player's session, under the RLS.
 */
export async function leagueSheetAction(
  slug: string,
  leagueId: string,
): Promise<LeagueSheetView | "error"> {
  const user = await getCurrentUser();
  if (!user) return "error";
  try {
    const client = await getSessionClient();
    const leagues = createSupabaseLeagueRepository(client);
    const [event, mine] = await Promise.all([
      getEvent({ events: publicEventReader() }).execute({
        competitionSlug: null,
        eventSlug: slug,
      }),
      listMyLeagues({ leagues }).execute(),
    ]);
    const league = mine.find((l) => l.id === leagueId);
    if (!league || event.results.length === 0) return "error";
    const result = await getLeagueEventResult({
      reveal: createSupabaseRevealRepository(client),
      leagues,
      jokers: createSupabaseLeagueJokerRepository(client),
      ranking: playerRanking(client),
    }).execute({ leagueId, eventId: event.id, league });
    const sheet = leagueSheet(result, event.results);
    const nameOf = nameOfAthlete(event);
    return {
      favourite: sheet.favourite && { ...sheet.favourite, name: nameOf(sheet.favourite.athleteId) },
      perfect: sheet.perfect,
      lines: sheet.lines.map((line) => {
        const hits = pickHits(line.podium, event.results);
        return {
          key: line.predictionId,
          rank: line.rank,
          pseudo: line.pseudo,
          mine: line.userId === user.userId,
          points: line.points,
          picks: [line.podium.first, line.podium.second, line.podium.third].map((id, i) => ({
            name: nameOf(id),
            hit: hits[i] === "pending" ? "missed" : hits[i]!,
          })),
        };
      }),
    };
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}
