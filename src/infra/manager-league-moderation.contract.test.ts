import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { managerLeagueModerationContract } from "./contract/manager-league-moderation.contract";
import { signedInPlayer } from "./contract/test-player";
import {
  createInMemoryManagerModerationStore,
  createSupabaseManagerLeagueModerationRepository,
} from "./index";

managerLeagueModerationContract("in-memory fake", async () => {
  const store = createInMemoryManagerModerationStore();
  const member = (userId: string, isOwner: boolean) => ({
    userId,
    pseudo: userId,
    bib: { number: 7, color: "blue" as const },
    isOwner,
    joinedAt: new Date().toISOString(),
    teamSize: 0,
    budgetLeft: 100,
  });
  return {
    admin: store.session({ isAdmin: true }),
    notAdmin: store.session({ isAdmin: false }),
    async newLeague(name) {
      const [leagueId, ownerId, memberId] = [1, 2, 3].map(() => crypto.randomUUID()) as [
        string,
        string,
        string,
      ];
      store.add({ id: leagueId, name, members: [member(ownerId, true), member(memberId, false)] });
      return { leagueId, ownerId, memberId };
    },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  managerLeagueModerationContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    sql(`update profiles set is_admin = true where id = '${admin.userId}'`);
    return {
      admin: createSupabaseManagerLeagueModerationRepository(admin.client),
      notAdmin: createSupabaseManagerLeagueModerationRepository(player.client),
      async newLeague(name) {
        const [owner, member] = await Promise.all([
          signedInPlayer(url, key),
          signedInPlayer(url, key),
        ]);
        const leagueId = sql(`insert into manager_leagues (name, owner_id, rules)
          values ('${name.replaceAll("'", "''")}', '${owner.userId}',
                  '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 2, "nextHours": 24}}')
          returning id`);
        sql(`insert into manager_members (league_id, user_id, joined_at) values
          ('${leagueId}', '${owner.userId}', now() - interval '1 minute'),
          ('${leagueId}', '${member.userId}', now())`);
        return { leagueId, ownerId: owner.userId, memberId: member.userId };
      },
    };
  });
} else {
  describe("Supabase Manager league moderation repository", () => {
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
