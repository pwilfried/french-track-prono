import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { NationalTeamAdminRepository } from "@/application/national-team-admin";
import type { FrenchAthletes } from "@/domain/national-team";

type GameRow = {
  opens_on: string;
  lock_at: string;
  team_size: number;
  min_per_gender: number;
  selection_points: number;
  rare_bonus: number;
  rare_below_percent: number;
  rare_min_players: number;
  final_points: number[];
  published_at: string | null;
};

/** The codes of the functions (supabase/migrations/…_national_team_games.sql). */
const CODES: Record<string, ErrorCode> = {
  "42501": "NOT_ADMIN",
  FT004: "COMPETITION_NOT_FOUND",
  FT113: "NATIONAL_TEAM_PUBLISHED",
  FT114: "NATIONAL_TEAM_NOT_FOUND",
  FT115: "NATIONAL_TEAM_DATES_INVALID",
  FT116: "NATIONAL_TEAM_TOO_FEW_FRENCH",
  FT117: "NATIONAL_TEAM_GENDER_SHORT",
};

/** The checks of `national_team_games`, by name: the message of a 23514 gives the broken one. */
const CHECKS: Record<string, ErrorCode> = {
  national_team_games_dates: "NATIONAL_TEAM_DATES_INVALID",
  national_team_games_size: "NATIONAL_TEAM_SIZE_INVALID",
  national_team_games_gender: "NATIONAL_TEAM_GENDER_IMPOSSIBLE",
  national_team_games_points: "NATIONAL_TEAM_POINTS_INVALID",
  national_team_games_rare: "NATIONAL_TEAM_RARE_INVALID",
};

function refuse(error: { code?: string; message?: string }): never {
  const check =
    error.code === "23514"
      ? Object.keys(CHECKS).find((name) => error.message?.includes(`"${name}"`))
      : undefined;
  const code = check ? CHECKS[check] : CODES[error.code ?? ""];
  throw new UseCaseError(code ?? "NATIONAL_TEAM_UNAVAILABLE", { cause: error.code });
}

/** « Ma sélection » of a competition in the back-office (#2342), through the admin functions. */
export function createSupabaseNationalTeamAdminRepository(
  client: SupabaseClient,
): NationalTeamAdminRepository {
  return {
    async find(competitionSlug) {
      const { data, error } = await client.rpc("admin_national_team", { p_slug: competitionSlug });
      if (error) refuse(error);
      const { game, french } = data as { game: GameRow | null; french: FrenchAthletes };
      return {
        game: game && {
          opensOn: game.opens_on,
          lockAt: new Date(game.lock_at).toISOString(),
          teamSize: game.team_size,
          minPerGender: game.min_per_gender,
          selectionPoints: game.selection_points,
          rareBonus: game.rare_bonus,
          rareBelowPercent: game.rare_below_percent,
          rareMinPlayers: game.rare_min_players,
          finalPoints: game.final_points,
          publishedAt: game.published_at,
        },
        french,
      };
    },
    async save(competitionSlug, rules) {
      const { error } = await client.rpc("admin_save_national_team", {
        p_slug: competitionSlug,
        p_opens_on: rules.opensOn,
        p_lock_at: rules.lockAt,
        p_team_size: rules.teamSize,
        p_min_per_gender: rules.minPerGender,
        p_selection_points: rules.selectionPoints,
        p_rare_bonus: rules.rareBonus,
        p_rare_below_percent: rules.rareBelowPercent,
        p_rare_min_players: rules.rareMinPlayers,
        p_final_points: rules.finalPoints,
      });
      if (error) refuse(error);
    },
    async publish(competitionSlug) {
      const { error } = await client.rpc("admin_publish_national_team", {
        p_slug: competitionSlug,
      });
      if (error) refuse(error);
    },
  };
}
