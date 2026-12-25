import { describe, it } from "vitest";

import { pentathlonAdminRepositoryContract } from "./contract/pentathlon-admin-repository.contract";
import { sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryPentathlonAdminStore,
  createSupabasePentathlonAdminRepository,
} from "./index";

pentathlonAdminRepositoryContract("in-memory fake", async () => {
  const store = createInMemoryPentathlonAdminStore({
    admins: ["adm"],
    competitions: {
      "mondiaux-penta": new Date(Date.now() + 40 * 86_400_000).toISOString(),
      "meeting-vide": null,
    },
  });
  return {
    admin: store.session("adm"),
    player: store.session("ana"),
    competitionSlug: "mondiaux-penta",
    emptySlug: "meeting-vide",
    moveFirstEvent: async (startsAt) => store.moveFirstEvent("mondiaux-penta", startsAt),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  pentathlonAdminRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const slug = `mondiaux-penta-${crypto.randomUUID().slice(0, 8)}`;
    const competitionId = sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Mondiaux Penta', current_date + 40, current_date + 48) returning id`);
    const eventId =
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      values ('${competitionId}', '${slug}-100m', '100 m', 'F', now() + interval '40 days',
              now() + interval '40 days') returning id`);
    sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}-vide', 'Meeting vide', current_date + 40, current_date + 40)`);
    return {
      admin: createSupabasePentathlonAdminRepository(admin.client),
      player: createSupabasePentathlonAdminRepository(player.client),
      competitionSlug: slug,
      emptySlug: `${slug}-vide`,
      moveFirstEvent: async (startsAt) => {
        sql(`update events set starts_at = '${startsAt}', lock_at = '${startsAt}'
          where id = '${eventId}'`);
      },
    };
  });
} else {
  describe("Supabase pentathlon admin repository", () => {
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
