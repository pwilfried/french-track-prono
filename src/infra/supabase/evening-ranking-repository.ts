import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { EveningRankingRepository } from "@/application/rankings";
import { bibOf } from "@/domain/bib";

type Row = {
  user_id: string;
  pseudo: string;
  bib_number: number;
  bib_color: string;
  club_name: string | null;
  points: number;
  perfect_podiums: number;
  winners_found: number;
  rank: number;
  change: number | null;
};

/**
 * « Ce soir » for all players added up by the database (#1953): evening_ranking gives one line per
 * player of the evening, read with the player's session (the row security of score_events). The
 * day shown is the evening of the lines; without any line, today.
 */
export function createSupabaseEveningRankingRepository(
  client: SupabaseClient,
): EveningRankingRepository {
  return {
    async evening(query) {
      const { data, error } = await client.rpc("evening_ranking", {
        p_competitions: query.competitionSlugs,
        p_today: query.today,
        p_finals_today: query.finalsToday ?? false,
      });
      if (error) throw new UseCaseError("RANKING_UNAVAILABLE");
      const rows = (data ?? []) as (Row & { day: string })[];
      return {
        day: rows[0]?.day ?? query.today,
        rows: rows.map((row) => ({
          userId: row.user_id,
          pseudo: row.pseudo,
          bib: bibOf(row.bib_number, row.bib_color),
          club: row.club_name,
          points: row.points,
          perfectPodiums: row.perfect_podiums,
          winnersFound: row.winners_found,
          rank: row.rank,
          change: row.change,
        })),
      };
    },
  };
}
