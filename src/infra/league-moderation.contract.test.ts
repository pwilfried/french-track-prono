import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { leagueModerationContract } from "./contract/league-moderation.contract";
import { promoteToAdmin, signedInPlayer, TEST_OUTFIT } from "./contract/test-player";
import {
  createInMemoryLeagueStore,
  createSupabaseLeagueModerationRepository,
  createSupabaseLeagueRepository,
} from "./index";

leagueModerationContract("in-memory fake", async () => {
  const store = createInMemoryLeagueStore();
  const player = (id: string) =>
    store.session({
      userId: id,
      pseudo: id,
      outfit: TEST_OUTFIT,
    });
  return {
    creator: player("creator"),
    reporter: player("reporter"),
    admin: store.moderation({ isAdmin: true }),
    notAdmin: store.moderation({ isAdmin: false }),
    competitionSlug: "contract-moderation-coming",
    makeIdle: store.setIdle,
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  leagueModerationContract("Supabase (local)", async () => {
    const [creator, reporter, admin] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    await promoteToAdmin(admin);
    sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('contract-league-coming', 'Test league coming', current_date + 400, current_date + 401)
      on conflict (slug) do nothing`);
    return {
      creator: createSupabaseLeagueRepository(creator.client),
      reporter: createSupabaseLeagueRepository(reporter.client),
      admin: createSupabaseLeagueModerationRepository(admin.client),
      notAdmin: createSupabaseLeagueModerationRepository(reporter.client),
      competitionSlug: "contract-league-coming",
      makeIdle: (userId) =>
        sql(`update profiles set created_at = now() - interval '52 days' where id = '${userId}';
          update auth.users set last_sign_in_at = now() - interval '52 days'
          where id = '${userId}'`),
    };
  });
} else {
  describe("Supabase league moderation repository", () => {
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
