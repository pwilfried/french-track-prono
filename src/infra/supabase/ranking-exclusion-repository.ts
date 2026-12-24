import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { PodiumFlag, RankingExclusionRepository } from "@/application/ranking-exclusions";

type FlagRow = {
  league_id: string;
  league_name: string;
  user_ids: string[];
  pseudos: string[];
  same_events: number;
  events: number;
  same_day: boolean;
};

/** What the exclusion functions raise (20261224140000, 20261224160000), as error codes. */
const CODES: Record<string, ErrorCode> = {
  "42501": "NOT_ADMIN",
  "22023": "RANKING_EXCLUSION_INVALID",
  P0002: "RANKING_EXCLUSION_INVALID",
  FT101: "RANKING_ALREADY_EXCLUDED",
  FT102: "PODIUM_FLAG_ALREADY_DISMISSED",
};

const refuse = (error: { code?: string }): never => {
  throw new UseCaseError(CODES[error.code ?? ""] ?? "RANKING_EXCLUSION_UNAVAILABLE");
};

/** The exclusions from a season ranking (#1316), by the admin's session: functions admin only. */
export function createSupabaseRankingExclusionRepository(
  client: SupabaseClient,
): RankingExclusionRepository {
  return {
    async podiumFlags(season) {
      const { data, error } = await client.rpc("admin_podium_flags", { p_season: season });
      if (error) return refuse(error);
      return ((data ?? []) as FlagRow[]).map(
        (row): PodiumFlag => ({
          leagueId: row.league_id,
          leagueName: row.league_name,
          season,
          // The pseudos come in the order of the ids; shown in their own order.
          players: row.user_ids
            .map((userId, i) => ({ userId, pseudo: row.pseudos[i] ?? "" }))
            .sort((a, b) => a.pseudo.localeCompare(b.pseudo, "fr")),
          sameEvents: row.same_events,
          events: row.events,
          sameDay: row.same_day,
        }),
      );
    },
    async dismissFlag({ leagueId, season, userIds }) {
      const { data, error } = await client.rpc("admin_dismiss_podium_flag", {
        p_league: leagueId,
        p_season: season,
        p_users: userIds,
      });
      if (error) return refuse(error);
      return data as string;
    },
    async exclude({ userIds, leagueId, season, reason }) {
      const { data, error } = await client.rpc("admin_exclude_from_ranking", {
        p_users: userIds,
        p_league: leagueId,
        p_season: season,
        p_reason: reason,
      });
      if (error) return refuse(error);
      return data as string;
    },
  };
}
