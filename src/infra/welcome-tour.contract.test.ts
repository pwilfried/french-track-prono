import { describe, it } from "vitest";

import { welcomeTourContract } from "./contract/welcome-tour.contract";
import { signedInPlayer } from "./contract/test-player";
import {
  createInMemoryClubDirectory,
  createInMemoryPlayerDetailsRepository,
  createInMemoryWelcomeTourRepository,
  createSupabasePlayerDetailsRepository,
  createSupabaseWelcomeTourRepository,
} from "./index";

welcomeTourContract("in-memory fake", async () => ({
  userId: "me",
  tours: createInMemoryWelcomeTourRepository(),
  details: createInMemoryPlayerDetailsRepository(createInMemoryClubDirectory()),
  // Each player only reaches their own store.
  other: { userId: "other", tours: createInMemoryWelcomeTourRepository() },
}));

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  welcomeTourContract("Supabase (local)", async () => {
    const [me, other] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    return {
      userId: me.userId,
      tours: createSupabaseWelcomeTourRepository(me.client),
      details: createSupabasePlayerDetailsRepository(me.client),
      other: {
        userId: other.userId,
        tours: createSupabaseWelcomeTourRepository(other.client),
      },
    };
  });
} else {
  describe("Supabase welcome tour repository", () => {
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
