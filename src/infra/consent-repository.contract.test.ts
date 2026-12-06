import { describe, it } from "vitest";

import { consentRepositoryContract } from "./contract/consent-repository.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryConsentRepository, createSupabaseConsentRepository } from "./index";

consentRepositoryContract("in-memory fake", async () => ({
  userId: "me",
  consents: createInMemoryConsentRepository(),
  // Each player only reaches their own store.
  other: { userId: "other", consents: createInMemoryConsentRepository() },
}));

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  consentRepositoryContract("Supabase (local)", async () => {
    const [me, other] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    return {
      userId: me.userId,
      consents: createSupabaseConsentRepository(me.client),
      other: { userId: other.userId, consents: createSupabaseConsentRepository(other.client) },
    };
  });
} else {
  describe("Supabase consent repository", () => {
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
