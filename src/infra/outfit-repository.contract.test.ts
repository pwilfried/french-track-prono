import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { outfitRepositoryContract } from "./contract/outfit-repository.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryOutfitRepository, createSupabaseOutfitRepository } from "./index";

outfitRepositoryContract("in-memory fake", async ({ winner }) => ({
  userId: "me",
  outfits: createInMemoryOutfitRepository(
    "me",
    winner ? { animals: ["ours", "lievre"], laurel: true } : undefined,
  ),
}));

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** One point in a javelin final of its own, and the gold trophy of a league. */
function win(userId: string) {
  const slug = `outfit-${crypto.randomUUID().slice(0, 8)}`;
  sql(`
    with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Outfit test', '2037-06-01', '2037-06-01') returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${slug}', 'Javelot', 'F', '2037-06-01 18:00+00', '2037-06-01 18:00+00' from c
      returning id, competition_id
    ), s as (
      insert into score_events (user_id, competition_id, event_id, source, points, reason)
      select '${userId}', competition_id, id, 'prediction', 1, 'test' from e
    )
    insert into trophies (user_id, season, kind, metal, league_id, league_name, animal)
    values ('${userId}', 2037, 'league', 'gold', gen_random_uuid(), 'Outfit test', 'ours')`);
}

if (url && key) {
  outfitRepositoryContract("Supabase (local)", async ({ winner }) => {
    const { userId, client } = await signedInPlayer(url, key);
    if (winner) win(userId);
    return { userId, outfits: createSupabaseOutfitRepository(client) };
  });
} else {
  describe("Supabase outfit repository", () => {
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
