import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { newAnimalRepositoryContract } from "./contract/new-animal-repository.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryNewAnimalRepository, createSupabaseNewAnimalRepository } from "./index";

newAnimalRepositoryContract("in-memory fake", async () =>
  createInMemoryNewAnimalRepository([{ animal: "ours", discipline: "Javelot", gender: "F" }]),
);

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** One point in a javelin final of its own. */
function win(userId: string) {
  const slug = `unlock-${crypto.randomUUID().slice(0, 8)}`;
  sql(`
    with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Unlock test', '2037-06-01', '2037-06-01') returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${slug}', 'Javelot', 'F', '2037-06-01 18:00+00', '2037-06-01 18:00+00' from c
      returning id, competition_id
    )
    insert into score_events (user_id, competition_id, event_id, source, points, reason)
    select '${userId}', competition_id, id, 'prediction', 1, 'test' from e`);
}

if (url && key) {
  newAnimalRepositoryContract("Supabase (local)", async () => {
    const { userId, client } = await signedInPlayer(url, key);
    win(userId);
    return createSupabaseNewAnimalRepository(client);
  });
} else {
  describe("Supabase new animal repository", () => {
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
