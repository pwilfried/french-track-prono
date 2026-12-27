import { describe, it } from "vitest";

import { createTestEvent, managerSeasonCompetitions, sql } from "./contract/database";
import { performanceRepositoryContract } from "./contract/performance-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryPerformanceStore, createSupabasePerformanceRepository } from "./index";

performanceRepositoryContract("in-memory fake", async () => {
  const eventId = crypto.randomUUID();
  const athleteIds = ["a1", "a2", "a3", "a4"];
  const store = createInMemoryPerformanceStore([{ id: eventId, day: "2027-06-01", athleteIds }]);
  return {
    eventId,
    athleteIds,
    outsiderId: "stranger",
    day: "2027-06-01",
    know: async (record) => store.know(record),
    lineUp: async (ids) => store.lineUp(eventId, ids),
    admin: store.session({ isAdmin: true }),
    player: store.session({ isAdmin: false }),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  performanceRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const { eventId, athleteIds, outsiderId } = createTestEvent();
    return {
      eventId,
      athleteIds,
      outsiderId,
      day: sql(`select (starts_at at time zone 'UTC')::date from events where id = '${eventId}'`),
      know: async (r) => {
        sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, source)
          select '${r.athleteId}', discipline, '${r.kind === "pb" ? "pr" : "sb"}', '${r.mark}',
                 ${r.value}, '${r.date}', 'admin'
          from events where id = '${eventId}'
          on conflict (athlete_id, discipline, kind, surface) do update
            set mark = excluded.mark, mark_value = excluded.mark_value,
                record_date = excluded.record_date, source = 'admin',
                result_event_id = null, before_results = null`);
      },
      // A Manager league of the player's own, with a lineup for the event's competition (its
      // predictions lock in an hour, so the lineup is still open).
      lineUp: async (ids) => {
        const { data, error } = await player.client.rpc("create_manager_league", {
          p_name: "Performances",
          p_public: false,
          p_competitions: managerSeasonCompetitions(),
        });
        if (error) throw new Error(error.message);
        sql(`insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
          select '${data as string}', competition_id, '${player.userId}',
                 array[${ids.map((id) => `'${id}'`).join(", ")}]::uuid[]
          from events where id = '${eventId}'`);
      },
      admin: createSupabasePerformanceRepository(admin.client),
      player: createSupabasePerformanceRepository(player.client),
    };
  });
} else {
  describe("Supabase performance repository", () => {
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
