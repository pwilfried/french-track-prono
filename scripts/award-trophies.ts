// #1134: the daily draw of the trophies, loaded by scripts/award-trophies.mjs. The same use case
// as the « Attribuer les trophées » button of the back-office, with a client carrying the
// service_role key of the project (an admin for the admin functions).
import type { SupabaseClient } from "@supabase/supabase-js";

import { awardDueTrophies } from "@/application/trophies";
import { competitionDay } from "@/domain/competition";
import { seasonName } from "@/domain/season";
import { createSupabaseGameMomentRepository } from "@/infra/supabase/game-moment-repository";
import { createSupabaseRankingRepository } from "@/infra/supabase/ranking-repository";
import { createSupabaseSeasonRepository } from "@/infra/supabase/season-repository";
import { createSupabaseTrophyRepository } from "@/infra/supabase/trophy-repository";

/**
 * Draws the trophies due today, Paris time: one line of report per season, and how many trophies
 * are new (#1294: written in job_runs).
 */
export async function awardTrophies(
  client: SupabaseClient,
  now = new Date(),
): Promise<{ lines: string[]; fresh: number }> {
  const done = await awardDueTrophies({
    trophies: createSupabaseTrophyRepository(client),
    ranking: createSupabaseRankingRepository(client),
    seasons: createSupabaseSeasonRepository(client),
    today: () => competitionDay(now.toISOString()),
    gameMoments: createSupabaseGameMomentRepository(client),
  }).execute();
  return {
    lines: done.map(
      (d) =>
        `Saison ${seasonName(d.season)} : ${d.awarded} trophée(s), ${d.fresh} nouveau(x) annoncé(s).`,
    ),
    fresh: done.reduce((n, d) => n + d.fresh, 0),
  };
}
