import { describe, it } from "vitest";

import { clubRankingSettingsContract } from "./contract/club-ranking-settings.contract";
import { lockSharedRow, sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryClubRankingSettingsStore,
  createSupabaseClubRankingSettingsRepository,
} from "./index";

clubRankingSettingsContract("in-memory fake", async () => {
  const store = createInMemoryClubRankingSettingsStore({ admins: ["adm"] });
  return { admin: store.session("adm"), player: store.session("ana"), restore: async () => {} };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  clubRankingSettingsContract("Supabase (local)", async () => {
    // One row for the whole game: other test files must not see it move under them.
    const free = await lockSharedRow("club_ranking_settings");
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    return {
      admin: createSupabaseClubRankingSettingsRepository(admin.client),
      player: createSupabaseClubRankingSettingsRepository(player.client),
      restore: async () => {
        sql("update club_ranking_settings set min_players = 3 where id");
        free();
      },
    };
  });
} else {
  describe("Supabase club ranking settings repository", () => {
    const message = "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set";
    if (process.env.REQUIRE_SUPABASE_TESTS) {
      it("has a local Supabase configured", () => {
        throw new Error(message);
      });
    } else {
      it.skip(`is skipped: ${message}`, () => {});
    }
  });
}
