import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";

import type { MySeasonData, MySeasonReader } from "@/application/my-season-data";
import { createSupabaseMySeasonReader } from "@/infra";

/** The seasons already asked during this page render; a new map outside a render. */
const askedThisRender = cache(() => new Map<string, Promise<MySeasonData>>());

/**
 * The signed-in player's season in one call (#1853), shared by the season and the badges of the
 * same page render. Read with their session, so never kept in the shared cache.
 */
export function playerSeason(client: SupabaseClient): MySeasonReader {
  const reader = createSupabaseMySeasonReader(client);
  return {
    read(userId, slugs) {
      const asked = askedThisRender();
      const key = `${userId}:${slugs.join(",")}`;
      if (!asked.has(key)) asked.set(key, reader.read(userId, slugs));
      return asked.get(key)!;
    },
  };
}
