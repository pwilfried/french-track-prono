import { afterAll, describe, expect, it } from "vitest";

import { createFictionalPlayers, deleteFictionalPlayers, sql } from "./contract/database";

if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
  describe("many fictional players (local Supabase)", () => {
    let players: string | undefined;
    afterAll(() => {
      if (players) deleteFictionalPlayers(players);
    });

    it("leaves the statistics of the table up to date, so that no reader gets a slow plan (#2169)", () => {
      const before = sql("select clock_timestamp()");
      players = createFictionalPlayers(120);
      const analyzed = sql(`select last_analyze > '${before}' from pg_stat_user_tables
        where relid = 'public.profiles'::regclass`);
      expect(analyzed).toBe("t");
    });
  });
} else {
  describe("many fictional players (local Supabase)", () => {
    const message =
      "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set (run `supabase start`)";
    if (process.env.REQUIRE_SUPABASE_TESTS) {
      it("has a local Supabase configured", () => {
        throw new Error(message);
      });
    } else {
      it.skip(`is skipped: ${message}`, () => {});
    }
  });
}
