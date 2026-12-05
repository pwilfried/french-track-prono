import { describe, it } from "vitest";

import { DEFAULT_CUTOVER } from "@/domain/season";

import { lockSharedRow, sql } from "./contract/database";
import { seasonRepositoryContract } from "./contract/season-repository.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemorySeasonStore, createSupabaseSeasonRepository } from "./index";

seasonRepositoryContract("in-memory fake", async () => {
  const store = createInMemorySeasonStore({ admins: ["adm"] });
  return {
    admin: store.session("adm"),
    player: store.session("ana"),
    restore: async () => {},
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  seasonRepositoryContract("Supabase (local)", async () => {
    // One row for the whole game: other test files must not see it move under them.
    const free = await lockSharedRow("season_settings");
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    sql(`update profiles set is_admin = true where id = '${admin.userId}'`);
    return {
      admin: createSupabaseSeasonRepository(admin.client),
      player: createSupabaseSeasonRepository(player.client),
      restore: async () => {
        sql(`update season_settings set cutover_month = ${DEFAULT_CUTOVER.month},
             cutover_day = ${DEFAULT_CUTOVER.day} where id`);
        free();
      },
    };
  });
} else {
  describe("Supabase season repository", () => {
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
