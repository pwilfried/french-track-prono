import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { NationalTeamRepository } from "@/application/national-team";
import type { PickableAthlete } from "@/domain/national-team-picks";

export type AthleteRow = Pick<PickableAthlete, "name" | "gender" | "disciplines"> & { id: string };
type MyNationalTeamRow = {
  lock_at: string;
  team_size: number;
  min_per_gender: number;
  selection_points: number;
  rare_bonus: number;
  rare_below_percent: number;
  rare_min_players: number;
  final_points: number[];
  picks: AthleteRow[];
  announcement: {
    announced_on: string;
    next_on: string | null;
    selected: { id: string; points: number; rare: boolean }[];
    great_absent: (AthleteRow & { percent: number }) | null;
  } | null;
};

/** The codes of the player's functions (supabase/migrations/…_national_team_picks.sql). */
const CODES: Record<string, ErrorCode> = {
  FT014: "ACCOUNT_BLOCKED",
  FT118: "NATIONAL_TEAM_NOT_OPEN",
  FT119: "NATIONAL_TEAM_LOCKED",
  FT120: "NATIONAL_TEAM_ATHLETE_INVALID",
  FT121: "NATIONAL_TEAM_COMPLETE",
  FT122: "NATIONAL_TEAM_GENDER_FULL",
  // Not the id of an athlete.
  "22P02": "NATIONAL_TEAM_ATHLETE_INVALID",
};

const refuse = (error: { code?: string }, fallback: ErrorCode): never => {
  throw new UseCaseError(CODES[error.code ?? ""] ?? fallback, { cause: error.code });
};

export const athleteOf = ({ id, name, gender, disciplines }: AthleteRow): PickableAthlete => ({
  athleteId: id,
  name,
  gender,
  disciplines,
});

/** The player's « Ma sélection » (#2098), through the functions that know who asks. */
export function createSupabaseNationalTeamRepository(
  client: SupabaseClient,
): NationalTeamRepository {
  return {
    async find(competitionSlug) {
      const { data, error } = await client.rpc("my_national_team", { p_slug: competitionSlug });
      if (error) return refuse(error, "NATIONAL_TEAM_UNREADABLE");
      const row = data as MyNationalTeamRow | null;
      return (
        row && {
          lockAt: new Date(row.lock_at).toISOString(),
          teamSize: row.team_size,
          minPerGender: row.min_per_gender,
          selectionPoints: row.selection_points,
          rareBonus: row.rare_bonus,
          rareBelowPercent: row.rare_below_percent,
          rareMinPlayers: row.rare_min_players,
          finalPoints: row.final_points,
          picks: row.picks.map(athleteOf),
          announcement: row.announcement && {
            announcedOn: row.announcement.announced_on,
            nextOn: row.announcement.next_on,
            selected: row.announcement.selected.map(({ id, points, rare }) => ({
              athleteId: id,
              points,
              rare,
            })),
            greatAbsent: row.announcement.great_absent && {
              ...athleteOf(row.announcement.great_absent),
              percent: row.announcement.great_absent.percent,
            },
          },
        }
      );
    },
    async athletes(competitionSlug) {
      const { data, error } = await client.rpc("national_team_athletes", {
        p_slug: competitionSlug,
      });
      if (error) return refuse(error, "ATHLETES_UNAVAILABLE");
      return (data as AthleteRow[]).map(athleteOf);
    },
    async setPick(competitionSlug, athleteId, picked) {
      const { error } = await client.rpc("set_national_team_pick", {
        p_slug: competitionSlug,
        p_athlete: athleteId,
        p_picked: picked,
      });
      if (error) refuse(error, "NATIONAL_TEAM_PICK_UNSAVED");
    },
  };
}
