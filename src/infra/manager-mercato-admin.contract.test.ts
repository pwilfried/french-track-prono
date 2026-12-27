import { afterAll, beforeAll, describe, it } from "vitest";

import { sql } from "./contract/database";
import { managerMercatoAdminContract } from "./contract/manager-mercato-admin.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryManagerMercatoAdminStore,
  createSupabaseManagerMercatoAdminRepository,
} from "./index";

managerMercatoAdminContract("in-memory fake", async () => {
  const store = createInMemoryManagerMercatoAdminStore();
  return {
    admin: store.session({ isAdmin: true }),
    notAdmin: store.session({ isAdmin: false }),
    async newStuckLeague() {
      const leagueId = crypto.randomUUID();
      store.add(leagueId, { statuses: ["not_yet", "bid"], dueRounds: 1 });
      return { leagueId };
    },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// The minute job (manager-rounds) closes the stuck round when it runs between the set-up and the
// rerun: seen on 27 Dec 2026 at 03:07:00 UTC, in the CI of #2716. Paused here, as in
// e2e/admin-manager-mercatos.spec.ts (#2457).
const setRoundsJob = (active: boolean) =>
  sql(`select cron.alter_job(jobid, active := ${active}) from cron.job
       where jobname = 'manager-rounds'`);

if (url && key) {
  beforeAll(() => {
    setRoundsJob(false);
  });
  afterAll(() => {
    setRoundsJob(true);
  });
  managerMercatoAdminContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    return {
      admin: createSupabaseManagerMercatoAdminRepository(admin.client),
      notAdmin: createSupabaseManagerMercatoAdminRepository(player.client),
      async newStuckLeague() {
        const [owner, bidder] = await Promise.all([
          signedInPlayer(url, key),
          signedInPlayer(url, key),
        ]);
        const tag = crypto.randomUUID().slice(0, 8);
        const athleteId =
          sql(`insert into athletes (slug, name, country_code, gender, manager_price)
          values ('mercato-contract-${tag}', 'Mercato Contrat ${tag}', 'FRA', 'F', 10)
          returning id`);
        // The first round (48 h) ended two hours ago and the job has not closed it.
        const leagueId = sql(`insert into manager_leagues (name, owner_id, rules, mercato_opened_at)
          values ('Bloquée ${tag}', '${owner.userId}',
                  '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 2, "nextHours": 24}}',
                  now() - interval '50 hours')
          returning id`);
        sql(`insert into manager_members (league_id, user_id, joined_at) values
          ('${leagueId}', '${owner.userId}', now() - interval '51 hours'),
          ('${leagueId}', '${bidder.userId}', now() - interval '51 hours')`);
        sql(`insert into manager_bids (league_id, user_id, athlete_id, amount)
          values ('${leagueId}', '${bidder.userId}', '${athleteId}', 15)`);
        return { leagueId };
      },
    };
  });
} else {
  describe("Supabase Manager mercato admin repository", () => {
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
