import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { disciplineRepositoryContract } from "./contract/discipline-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryDisciplineStore, createSupabaseDisciplineRepository } from "./index";

disciplineRepositoryContract("in-memory fake", async () => {
  const store = createInMemoryDisciplineStore(
    [
      ...["100 m", "200 m"].map((name) => ({
        name,
        family: "sprint" as const,
        unit: "time" as const,
        lowerIsBetter: true,
        tolerance: 0.05,
        chronoMargin: 0.1,
        markRange: { min: 9, max: 14 },
      })),
      {
        name: "Saut en hauteur",
        family: "vertical_jumps",
        unit: "distance",
        lowerIsBetter: false,
        tolerance: 0.02,
        chronoMargin: 0.05,
        markRange: { min: 1.5, max: 2.6 },
      },
    ],
    { "100 m": { events: 2, used: true, marks: { count: 12, lowest: 9.8, highest: 12 } } },
  );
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
  disciplineRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const before = sql(`select jsonb_agg(jsonb_build_object('name', name, 'tolerance', tolerance,
      'chrono_margin', chrono_margin, 'mark_min', mark_min, 'mark_max', mark_max)) from disciplines where family = 'sprint'`);
    return {
      admin: createSupabaseDisciplineRepository(admin.client),
      player: createSupabaseDisciplineRepository(player.client),
      restore: async () =>
        void sql(`update disciplines d set tolerance = b.tolerance, chrono_margin = b.chrono_margin,
            mark_min = b.mark_min, mark_max = b.mark_max
          from jsonb_to_recordset('${before}') b(name text, tolerance numeric, chrono_margin numeric,
            mark_min numeric, mark_max numeric)
          where d.name = b.name`),
    };
  });
} else {
  describe("Supabase discipline repository", () => {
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
