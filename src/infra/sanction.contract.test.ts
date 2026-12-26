import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { sanctionContract } from "./contract/sanction.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemorySanctionStore, createSupabaseSanctionRepository } from "./index";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

sanctionContract("in-memory fake", async () => {
  const store = createInMemorySanctionStore();
  return {
    player: store.session("me"),
    other: store.session("other"),
    async give({ kind, reason, startedDaysAgo, endsInDays }) {
      store.add("me", {
        kind,
        reason,
        startsAt: inDays(-startedDaysAgo),
        endsAt: endsInDays === null ? null : inDays(endsInDays),
      });
    },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const quote = (text: string) => `'${text.replaceAll("'", "''")}'`;

if (url && key) {
  sanctionContract("Supabase (local)", async () => {
    const [player, other] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    return {
      player: createSupabaseSanctionRepository(player.client),
      other: createSupabaseSanctionRepository(other.client),
      async give({ kind, reason, startedDaysAgo, endsInDays }) {
        sql(`insert into player_sanctions (user_id, kind, reason, starts_at, ends_at)
          values ('${player.userId}', '${kind}', ${quote(reason)},
                  now() - interval '${startedDaysAgo} days',
                  ${endsInDays === null ? "null" : `now() + interval '${endsInDays} days'`})`);
      },
    };
  });
} else {
  describe("Supabase sanction repository", () => {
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
