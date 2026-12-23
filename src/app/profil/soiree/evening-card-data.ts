import { UseCaseError } from "@/application/errors";
import { getMyEveningCard } from "@/application/evening-card";
import type { Bib } from "@/domain/bib";
import { competitionDay } from "@/domain/competition";
import { eveningCompetitions, type EveningCard } from "@/domain/evening-card";
import { createSupabaseLeagueJokerRepository, createSupabaseLeagueRepository } from "@/infra";

import { loadCompetitions, loadMyLeagues } from "../../competition";
import { playerRanking } from "../../player-ranking";
import { publicEventReader } from "../../public-data";
import { getSessionClient } from "../../session";

/**
 * « Ma soirée » (#1353) for the signed-in player, read with their session: the competitions under
 * way today or last night, the player's own score lines. `withLeagues`: the place in the league
 * too (the image); without, only whether there is a card to offer (the home page, one light
 * read). Null when there is nothing to offer or it cannot be read.
 */
export async function loadEveningCard(
  player: { userId: string; pseudo: string; bib: Bib },
  now: Date,
  withLeagues: boolean,
): Promise<EveningCard | null> {
  const today = competitionDay(now.toISOString());
  const { coming, past } = await loadCompetitions();
  const competitions = eveningCompetitions([...coming, ...past], today);
  if (competitions.length === 0) return null;
  const client = await getSessionClient();
  try {
    return await getMyEveningCard({
      ranking: playerRanking(client),
      leagues: createSupabaseLeagueRepository(client),
      jokers: createSupabaseLeagueJokerRepository(client),
      events: publicEventReader(),
    }).execute({
      ...player,
      today,
      competitions: competitions.map((c) => ({ slug: c.slug, name: c.name })),
      leagues: withLeagues ? await loadMyLeagues() : [],
    });
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}
