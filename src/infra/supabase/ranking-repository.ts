import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { RankingLine, RankingRepository } from "@/application/rankings";
import { bibOf } from "@/domain/bib";
import type { DisciplineFamily } from "@/domain/discipline";
import type { JokerPoints } from "@/domain/league-jokers";
import type { ScoreReason } from "@/domain/scoring";

type Row = {
  user_id: string;
  event_id: string;
  points: number;
  detail: { reasons?: ScoreReason[]; jokers?: Partial<JokerPoints>; winnerMark?: number };
  profiles: {
    pseudo: string;
    bib_number: number;
    bib_color: string;
    club: { id: string; name: string } | null;
  };
  events: {
    starts_at: string;
    lock_at: string;
    disciplines: { family: DisciplineFamily } | null;
  };
};

/** Score lines as a signed-in player reads them, with the players' ids; the general ranking pages are read by ranking-page-repository.ts (#1357, #1854). */
export function createSupabaseRankingRepository(client: SupabaseClient): RankingRepository {
  return {
    async competitionLines(competitionSlug) {
      // The competition id first, then its score lines by the indexed competition_id (#1413): a
      // filter on the embedded slug is not pushed into the scan, which then reads every score line
      // of every season and checks each player's block, once per competition of the season.
      const competition = await client
        .from("competitions")
        .select("id")
        .eq("slug", competitionSlug)
        .maybeSingle<{ id: string }>();
      if (competition.error) throw new UseCaseError("RANKING_UNAVAILABLE");
      if (!competition.data) return [];
      const { data, error } = await client
        .from("score_events")
        .select("user_id, event_id, points, detail, profiles!inner(pseudo, bib_number, bib_color, club:clubs(id, name)), events!inner(starts_at, lock_at, disciplines(family))")
        .eq("competition_id", competition.data.id)
        .returns<Row[]>();
      if (error) throw new UseCaseError("RANKING_UNAVAILABLE");
      return data.map(
        (row): RankingLine => ({
          userId: row.user_id,
          pseudo: row.profiles.pseudo,
          bib: bibOf(row.profiles.bib_number, row.profiles.bib_color),
          // Only when there is one: the line stays as the contract describes it otherwise.
          ...(row.profiles.club ? { club: row.profiles.club.name, clubId: row.profiles.club.id } : {}),
          points: row.points,
          reasons: row.detail.reasons ?? [],
          ...(row.detail.jokers ? { jokers: row.detail.jokers } : {}),
          ...(row.detail.winnerMark != null ? { winnerMark: Number(row.detail.winnerMark) } : {}),
          eventId: row.event_id,
          eventStartsAt: new Date(row.events.starts_at).toISOString(),
          eventLockAt: new Date(row.events.lock_at).toISOString(),
          ...(row.events.disciplines ? { eventFamily: row.events.disciplines.family } : {}),
        }),
      );
    },
  };
}
