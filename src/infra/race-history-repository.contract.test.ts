import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { raceHistoryRepositoryContract } from "./contract/race-history-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryRaceHistoryStore, createSupabaseRaceHistoryRepository } from "./index";

raceHistoryRepositoryContract("in-memory fake", async () => {
  const athlete = (athleteId: string) => ({
    athleteId,
    slug: athleteId,
    name: `Fictive ${athleteId}`,
    countryCode: "FRA",
    birthDate: null,
  });
  const store = createInMemoryRaceHistoryStore({
    admins: ["adm"],
    athletes: [athlete("a1"), athlete("a2")],
  });
  return {
    admin: store.session("adm"),
    player: store.session("ana"),
    athleteIds: ["a1", "a2"],
    name: "Meeting fictif",
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  raceHistoryRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const tag = crypto.randomUUID().slice(0, 8);
    const athlete = (n: number) =>
      sql(`insert into athletes (slug, name, country_code, gender)
        values ('courses-${tag}-${n}', 'Fictive ${tag} ${n}', 'FRA', 'F') returning id`);
    return {
      admin: createSupabaseRaceHistoryRepository(admin.client),
      player: createSupabaseRaceHistoryRepository(player.client),
      athleteIds: [athlete(1), athlete(2)],
      name: `Meeting fictif ${tag}`,
    };
  });
} else {
  describe("Supabase race history repository", () => {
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
