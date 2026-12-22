import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";

import type { RankingLine, RankingRepository } from "@/application/rankings";
import { createSupabaseRankingRepository } from "@/infra";

/** The score lines already asked during this page render; a new map outside a render. */
const askedThisRender = cache(() => new Map<string, Promise<RankingLine[]>>());

/**
 * The score lines as a signed-in player reads them, with the players' ids: their leagues and
 * « Ce soir » (#1357). Read with their session, so kept for this page render only, never in the
 * shared cache. The general ranking comes added up by the database (#1854, `ranking_page`).
 */
export function playerRanking(client: SupabaseClient): RankingRepository {
  const repository = createSupabaseRankingRepository(client);
  return {
    competitionLines(slug, userIds) {
      const asked = askedThisRender();
      const key = userIds ? `${slug}:${[...userIds].sort().join(",")}` : slug;
      if (!asked.has(key)) asked.set(key, repository.competitionLines(slug, userIds));
      return asked.get(key)!;
    },
  };
}
