import { createHash, randomBytes } from "node:crypto";
import { describe, it } from "vitest";

import { adminPushContract } from "./contract/admin-push.contract";
import { sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryAdminPushStore,
  createPublicSupabaseClient,
  createSupabaseAdminPushRepository,
  createSupabasePushOpenRepository,
} from "./index";

adminPushContract("in-memory fake", async () => {
  const store = createInMemoryAdminPushStore();
  return {
    admin: store.as({ admin: true }),
    player: store.as(),
    opens: store.opens,
    giveToken: store.giveToken,
  };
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
      opens: createSupabasePushOpenRepository(createPublicSupabaseClient()),
      giveToken: (pushId) => {
        const token = randomBytes(32).toString("hex");
        const hash = createHash("sha256").update(token).digest("hex");
        const tokens = JSON.stringify([{ ref: `push:${pushId}`, hash }]);
        sql(`select private.admin_push_save_tokens('${tokens}')`);
        return token;
      },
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
