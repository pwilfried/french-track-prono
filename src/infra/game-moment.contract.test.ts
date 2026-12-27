import { describe, it } from "vitest";

import { createTestEvent, sql } from "./contract/database";
import { gameMomentContract } from "./contract/game-moment.contract";
import { promoteToAdmin, signedInPlayer, TEST_OUTFIT } from "./contract/test-player";
import { createInMemoryGameMomentStore, createSupabaseGameMomentRepository } from "./index";

gameMomentContract("in-memory fake", async () => {
  const store = createInMemoryGameMomentStore({
    competitions: { meeting: { name: "Meeting", evenings: [] } },
    players: {
      ana: { pseudo: "Ana", outfit: TEST_OUTFIT },
      bob: { pseudo: "Bob", outfit: TEST_OUTFIT },
    },
  });
  return {
    admin: store.as("admin", { admin: true }),
    leader: store.as("ana"),
    reader: store.as("cid"),
    competitionSlug: "meeting",
    competitionName: "Meeting",
    leaderId: "ana",
    leaderPseudo: "Ana",
    otherId: "bob",
    otherPseudo: "Bob",
    day: "2027-02-14",
    season: 2090,
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** An evening of this test alone: the moments of an evening are global to the game. */
const testDay = () => {
  const date = new Date(Date.UTC(2060 + Math.floor(Math.random() * 40), 0, 1));
  date.setUTCDate(1 + Math.floor(Math.random() * 365));
  return date.toISOString().slice(0, 10);
};

if (url && key) {
  gameMomentContract("Supabase (local)", async () => {
    const [admin, leader, other, reader] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    await promoteToAdmin(admin);
    const { competitionSlug } = createTestEvent();
    const pseudoOf = (id: string) => sql(`select pseudo from profiles where id = '${id}'`).trim();
    return {
      admin: createSupabaseGameMomentRepository(admin.client),
      leader: createSupabaseGameMomentRepository(leader.client),
      reader: createSupabaseGameMomentRepository(reader.client),
      competitionSlug,
      competitionName: sql(
        `select name from competitions where slug = '${competitionSlug}'`,
      ).trim(),
      leaderId: leader.userId,
      leaderPseudo: pseudoOf(leader.userId),
      otherId: other.userId,
      otherPseudo: pseudoOf(other.userId),
      day: testDay(),
      season: 2060 + Math.floor(Math.random() * 40),
    };
  });
} else {
  describe("Supabase game moment repository", () => {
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
