import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { RankingPageRepository } from "@/application/ranking-page";
import { bibOf } from "@/domain/bib";

type PageRow = {
  line_no: number;
  rank: number;
  pseudo: string;
  bib_number: number;
  bib_color: string;
  club_id: string | null;
  club_name: string | null;
  points: number;
  perfect_podiums: number;
  winners_found: number;
  change: number | null;
  is_me: boolean;
  players: number;
};

type ClubRow = {
  club_id: string;
  club_name: string;
  players: number;
  average: number | string;
  rank: number;
  members: { pseudo: string; points: number; me: boolean }[];
};

/**
 * The rankings added up by the database (#1854): ranking_page and club_ranking, which never give
 * a player's id (#1357). Read with a player's session, their own line is marked; without one (a
 * visitor), none is.
 */
export function createSupabaseRankingPageRepository(client: SupabaseClient): RankingPageRepository {
  return {
    async page(query) {
      const { data, error } = await client.rpc("ranking_page", {
        p_competitions: query.competitionSlugs,
        p_previous: query.previousSlugs ?? null,
        p_family: query.family ?? null,
        p_offset: query.offset,
        p_limit: query.limit,
      });
      if (error) throw new UseCaseError("RANKING_UNAVAILABLE");
      const rows = (data ?? []) as PageRow[];
      return {
        players: rows[0]?.players ?? 0,
        lines: rows.map((row) => ({
          line: row.line_no,
          rank: row.rank,
          pseudo: row.pseudo,
          bib: bibOf(row.bib_number, row.bib_color),
          club: row.club_name,
          clubId: row.club_id,
          points: row.points,
          perfectPodiums: row.perfect_podiums,
          winnersFound: row.winners_found,
          change: row.change,
          isMe: row.is_me,
        })),
      };
    },
    async clubs(query) {
      const { data, error } = await client.rpc("club_ranking", {
        p_competitions: query.competitionSlugs,
        p_min_players: query.minPlayers,
      });
      if (error) throw new UseCaseError("RANKING_UNAVAILABLE");
      return ((data ?? []) as ClubRow[]).map((row) => ({
        clubId: row.club_id,
        name: row.club_name,
        players: row.players,
        average: Number(row.average),
        rank: row.rank,
        members: row.members.map((m) => ({ pseudo: m.pseudo, points: m.points, isMe: m.me })),
      }));
    },
  };
}
