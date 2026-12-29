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
    expressEvening: async (state) => store.score(eventId, { express: state === "published" }),
    nationalTeam: async (state) => store.score(eventId, { nationalTeam: state === "published" }),
    endSeason: async () => store.endSeasons(eventId, 1),
    makeHeat: async () => store.score(eventId, { individualFinal: false }),
    makeRelay: async () => store.score(eventId, { individualFinal: false }),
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
      expressEvening: async (state) => {
        if (state === "draft") {
          sql(`with v as (
              insert into express_evenings (competition_id)
              select competition_id from events where id = '${eventId}' returning id
            )
            insert into express_events (evening_id, event_id, position)
            select id, '${eventId}', 1 from v`);
        } else {
          sql(`update express_evenings set published_at = now(), lock_at = now()
            where id in (select evening_id from express_events where event_id = '${eventId}')`);
        }
      },
      nationalTeam: async (state) => {
        if (state === "draft") {
          sql(`insert into national_team_games
              (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points,
               rare_bonus, rare_below_percent, rare_min_players, final_points)
            select competition_id, current_date - 30, now(), 2, 0, 1, 2, 10, 50, '{8,7,6,5,4,3,2,1}'
            from events where id = '${eventId}'`);
        } else {
          sql(`update national_team_games set published_at = now()
            where competition_id = (select competition_id from events where id = '${eventId}')`);
        }
      },
      endSeason: async () => {
        sql(`with l as (
            insert into manager_leagues (name, owner_id, rules, competition_ids)
            select 'Saison finie', '${player.userId}', '{}', array[competition_id]
            from events where id = '${eventId}' returning id, competition_ids
          ), d as (
            insert into manager_matchdays (league_id, round, competition_id)
            select id, 1, competition_ids[1] from l
          )
          insert into manager_honours (league_id, standings, duels, players)
          select id, '[]', '[]', '[]' from l`);
      },
      makeHeat: async () => {
        sql(`update events set round = 'series' where id = '${eventId}'`);
      },
      makeRelay: async () => {
        // Its own teams: the athletes of a test event are shared with other tests.
        sql(`with team as (
            insert into athletes (slug, name, country_code, gender, kind)
            values ('relay-${eventId}', 'Relais de test', 'FRA', 'F', 'team') returning id
          ), gone as (delete from entries where event_id = '${eventId}')
          insert into entries (event_id, athlete_id) select '${eventId}', id from team`);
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
