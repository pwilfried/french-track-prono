import type { SupabaseClient } from "@supabase/supabase-js";

import type { ChampionshipHomeRepository } from "@/application/championship-home";
import { UseCaseError } from "@/application/errors";

type Standing = { points: number; rank: number; players: number };
type Row = {
  slug: string;
  name: string;
  national_team: {
    lock_at: string;
    picked: number;
    size: number;
    announcement: (Standing & { at: string; going: number }) | null;
    final: (Standing & { ends_on: string }) | null;
  } | null;
  pentathlon: {
    lock_at: string;
    answered: number;
    final: (Standing & { ranked_at: string }) | null;
  } | null;
};

/** The player's championship games for the home (#2345), in one call of their own session. */
export function createSupabaseChampionshipHomeRepository(
  client: SupabaseClient,
): ChampionshipHomeRepository {
  return {
    async mine() {
      const { data, error } = await client.rpc("home_championship_games");
      if (error) {
        throw new UseCaseError("CHAMPIONSHIP_HOME_UNREADABLE", { cause: error.code });
      }
      return ((data ?? []) as Row[]).map(({ slug, name, national_team: team, pentathlon }) => ({
        slug,
        name,
        nationalTeam: team && {
          lockAt: new Date(team.lock_at).toISOString(),
          picked: team.picked,
          size: team.size,
          announcement: team.announcement,
          final: team.final && {
            endsOn: team.final.ends_on,
            points: team.final.points,
            rank: team.final.rank,
            players: team.final.players,
          },
        },
        pentathlon: pentathlon && {
          lockAt: new Date(pentathlon.lock_at).toISOString(),
          answered: pentathlon.answered,
          final: pentathlon.final && {
            rankedAt: pentathlon.final.ranked_at,
            points: pentathlon.final.points,
            rank: pentathlon.final.rank,
            players: pentathlon.final.players,
          },
        },
      }));
    },
  };
}
