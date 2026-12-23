import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { disciplineSheetRepositoryContract } from "./contract/discipline-sheet-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryDisciplineSheetStore,
  createSupabaseDisciplineSheetRepository,
} from "./index";

disciplineSheetRepositoryContract("in-memory fake", async () => {
  const store = createInMemoryDisciplineSheetStore([
    {
      name: "100 m",
      unit: "time",
      lowerIsBetter: true,
      description: null,
      tip: null,
      records: [],
    },
  ]);
  return {
    admin: store.session({ isAdmin: true }),
    player: store.session({ isAdmin: false }),
    restore: async () => {},
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  disciplineSheetRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const texts = sql(
      "select json_build_object('d', description, 't', tip) from disciplines where name = '100 m'",
    );
    const records = sql(
      "select coalesce(json_agg(r), '[]') from discipline_records r where discipline = '100 m'",
    );
    const quote = (text: string) => `'${text.replace(/'/g, "''")}'`;
    return {
      admin: createSupabaseDisciplineSheetRepository(admin.client),
      player: createSupabaseDisciplineSheetRepository(player.client),
      restore: async () => {
        sql(
          `update disciplines set description = (${quote(texts)}::json ->> 'd'),
             tip = (${quote(texts)}::json ->> 't') where name = '100 m'`,
        );
        sql(`delete from discipline_records where discipline = '100 m';
          insert into discipline_records
          select * from json_populate_recordset(null::discipline_records, ${quote(records)}::json)`);
      },
    };
  });
} else {
  describe("Supabase discipline sheet repository", () => {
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
