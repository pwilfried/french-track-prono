import type { SupabaseClient } from "@supabase/supabase-js";

import type { AthleteDirectory } from "@/application/browse-athletes";
import { UseCaseError } from "@/application/errors";
import type { AthleteListItem } from "@/domain/athlete-list";
import type { DisciplineFamily } from "@/domain/discipline";
import { isCountedLevel } from "@/domain/race-history";

type ListRow = {
  athlete_id: string;
  slug: string;
  name: string;
  country_code: string;
  gender: "F" | "M" | "X";
  discipline: string | null;
  family: DisciplineFamily | null;
  pb: string | null;
  sb: string | null;
  manager_price: number;
  races: number;
  scheduled: number;
  total: number;
};

/** Public functions (#1345): any client works, a visitor's included. */
export function createSupabaseAthleteDirectory(client: SupabaseClient): AthleteDirectory {
  return {
    async list(query) {
      const { data: found, error } = await client.rpc("athlete_list", {
          p_query: query.query,
          p_families: query.families,
          p_sex: query.sex,
          p_france: query.france,
          p_level: query.level,
          p_regular: query.regular,
          p_max_price: query.maxPrice,
          p_sort: query.sort,
          p_limit: query.limit,
          p_offset: query.offset,
      });
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const data = (found ?? []) as ListRow[];
      return {
        items: data.map(
          (r): AthleteListItem => ({
            athleteId: r.athlete_id,
            slug: r.slug,
            name: r.name,
            countryCode: r.country_code.trim(),
            gender: r.gender,
            discipline: r.discipline,
            family: r.family,
            pb: r.pb,
            sb: r.sb,
            price: r.manager_price,
            races: r.races,
            scheduled: r.scheduled,
          }),
        ),
        total: data.length > 0 ? Number(data[0].total) : 0,
      };
    },

    async participation(athleteId) {
      const { data: found, error } = await client.rpc("athlete_participation", {
        p_athlete: athleteId,
      });
      if (error) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      const data = (found ?? []) as {
        season: number;
        race_level: string;
        races: number;
        scheduled: number;
      }[];
      return data.flatMap((r) =>
        isCountedLevel(r.race_level)
          ? [{ season: r.season, level: r.race_level, races: r.races, scheduled: r.scheduled }]
          : [],
      );
    },

    async gameSeason() {
      const { data, error } = await client.rpc("athlete_game_season");
      const row = ((data ?? []) as { current_season: number; games_played: number }[])[0];
      if (error || !row) throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return { currentSeason: row.current_season, gamesPlayed: row.games_played };
    },
  };
}
