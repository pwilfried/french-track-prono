import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { RankingLine, RankingRepository } from "@/application/rankings";
import { bibOf } from "@/domain/bib";
import type { DisciplineFamily } from "@/domain/discipline";
import type { JokerPoints } from "@/domain/league-jokers";
import type { ScoreReason } from "@/domain/scoring";

type Row = {
  pseudo: string;
  bib_number: number;
  bib_color: string;
  club_id: string | null;
  club_name: string | null;
  points: number;
  detail: { reasons?: ScoreReason[]; jokers?: Partial<JokerPoints>; winnerMark?: number };
  event_id: string;
  starts_at: string;
  lock_at: string;
  family: DisciplineFamily | null;
};

/**
 * The score lines of the public ranking, as a visitor reads them (#573): through
 * `public_ranking_lines`, which never gives a player's id (#1357). A line's `userId` is then the
 * player's pseudo, unique whatever the case: enough to rank, nothing to link to an account.
 */
export function createSupabasePublicRankingRepository(client: SupabaseClient): RankingRepository {
  return {
    async competitionLines(competitionSlug) {
      const { data, error } = await client.rpc("public_ranking_lines", {
        p_competition: competitionSlug,
      });
      if (error) throw new UseCaseError("RANKING_UNAVAILABLE");
      return ((data ?? []) as Row[]).map(
        (row): RankingLine => ({
          userId: row.pseudo,
          pseudo: row.pseudo,
          bib: bibOf(row.bib_number, row.bib_color),
          ...(row.club_id ? { club: row.club_name, clubId: row.club_id } : {}),
          points: row.points,
          reasons: row.detail.reasons ?? [],
          ...(row.detail.jokers ? { jokers: row.detail.jokers } : {}),
          ...(row.detail.winnerMark != null ? { winnerMark: Number(row.detail.winnerMark) } : {}),
          eventId: row.event_id,
          eventStartsAt: new Date(row.starts_at).toISOString(),
          eventLockAt: new Date(row.lock_at).toISOString(),
          ...(row.family ? { eventFamily: row.family } : {}),
        }),
      );
    },
  };
}
