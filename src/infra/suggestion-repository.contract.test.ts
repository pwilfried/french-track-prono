import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { suggestionRepositoryContract } from "./contract/suggestion-repository.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemorySuggestionStore, createSupabaseSuggestionRepository } from "./index";

suggestionRepositoryContract("in-memory fake", async () => {
  const store = createInMemorySuggestionStore();
  return {
    me: { userId: "me", suggestions: store.session({ userId: "me", pseudo: "Moi" }) },
    other: { userId: "other", suggestions: store.session({ userId: "other" }) },
    admin: store.session({ userId: "admin", isAdmin: true }),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  suggestionRepositoryContract("Supabase (local)", async () => {
    const [me, other, admin] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    sql(`update profiles set is_admin = true where id = '${admin.userId}'`);
    return {
      me: { userId: me.userId, suggestions: createSupabaseSuggestionRepository(me.client) },
      other: {
        userId: other.userId,
        suggestions: createSupabaseSuggestionRepository(other.client),
      },
      admin: createSupabaseSuggestionRepository(admin.client),
    };
  });
} else {
  describe("Supabase suggestion repository", () => {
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
