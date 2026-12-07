import { describe, it } from "vitest";

import { animalsOfDisciplines } from "@/domain/family-ranking";

import { familyRankingContract } from "./contract/family-ranking.contract";
import { signedInPlayer } from "./contract/test-player";
import {
  createInMemoryFamilyRankingRepository,
  createSupabaseFamilyRankingRepository,
  createSupabasePlayerDetailsRepository,
} from "./index";

const known = [
  { name: "100 m", family: "sprint" as const },
  { name: "200 m", family: "sprint" as const },
  { name: "Javelot", family: "throws" as const },
  { name: "Triple saut", family: "horizontal_jumps" as const },
  { name: "Saut en longueur", family: "horizontal_jumps" as const },
  { name: "Saut à la perche", family: "vertical_jumps" as const },
];

familyRankingContract("in-memory fake", async () => {
  const families = createInMemoryFamilyRankingRepository();
  return {
    families,
    async enrol(disciplines, agreed) {
      const id = crypto.randomUUID();
      families.set(id, animalsOfDisciplines(disciplines, known), agreed);
      return id;
    },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  familyRankingContract("Supabase (local)", async () => {
    const reader = await signedInPlayer(url, key);
    return {
      families: createSupabaseFamilyRankingRepository(reader.client),
      async enrol(disciplines, agreed) {
        const player = await signedInPlayer(url, key);
        await createSupabasePlayerDetailsRepository(player.client).save(player.userId, {
          sex: null,
          disciplines,
          clubId: null,
          familyRanking: agreed,
        });
        return player.userId;
      },
    };
  });
} else {
  describe("Supabase family ranking repository", () => {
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
