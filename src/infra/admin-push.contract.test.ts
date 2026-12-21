import { describe, it } from "vitest";

import { adminPushContract } from "./contract/admin-push.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryAdminPushStore, createSupabaseAdminPushRepository } from "./index";

adminPushContract("in-memory fake", async () => {
  const store = createInMemoryAdminPushStore();
  return { admin: store.as({ admin: true }), player: store.as() };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  adminPushContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    return {
      admin: createSupabaseAdminPushRepository(admin.client),
      player: createSupabaseAdminPushRepository(player.client),
    };
  });
} else {
  describe("Supabase admin push repository", () => {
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
