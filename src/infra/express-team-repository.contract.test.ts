import { createClient } from "@supabase/supabase-js";
import { describe, it } from "vitest";

import { seedAthletes, sql } from "./contract/database";
import { expressTeamRepositoryContract } from "./contract/express-team-repository.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryExpressTeamStore, createSupabaseExpressTeamRepository } from "./index";

const PRICES = [15, 12, 10, 7, 4];
const DISCIPLINES = ["100 m", "1500 m", "Saut en longueur"];

expressTeamRepositoryContract("in-memory fake", async () => {
  let now = new Date("2030-08-13T10:00:00Z");
  const events = DISCIPLINES.map((_, i) => ({
    eventId: `event-${i}`,
    athleteIds: PRICES.map((_, n) => `athlete-${i}-${n}`),
  }));
  const store = createInMemoryExpressTeamStore(
    [
      {
        id: "evening",
        competitionName: "Meeting Express",
        city: null,
        budget: 30,
        lockAt: "2030-08-13T18:15:00.000Z",
        events: events.map((e, i) => ({
          eventId: e.eventId,
          discipline: DISCIPLINES[i]!,
          gender: "F",
          startsAt: "2030-08-13T18:15:00.000Z",
          athletes: e.athleteIds.map((athleteId, n) => ({
            athleteId,
            name: athleteId,
            countryCode: "FRA",
            seasonBest: null,
            price: PRICES[n]!,
            withdrawn: i === 0 && n === 2,
          })),
        })),
      },
    ],
    { now: () => now },
  );
  return {
    player: store.session("player"),
    other: store.session("other"),
    visitor: store.session(null),
    playerId: "player",
    eveningId: "evening",
    events,
    lock: async () => {
      now = new Date("2030-08-13T18:16:00Z");
    },
    enterPlaces: async (event, places) => {
      const { eventId, athleteIds } = events[event]!;
      for (const athleteId of athleteIds) store.enterResult(eventId, athleteId, null);
      for (const [n, place] of places)
        store.enterResult(eventId, athleteIds[n - 1]!, { status: "ok", place });
    },
    shareLeague: async () => store.addLeague(["player", "other"]),
    cancel: async (event) => store.cancelEvent(events[event]!.eventId),
    restore: async () => {},
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  expressTeamRepositoryContract("Supabase (local)", async () => {
    const [player, other] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    const slug = `express-team-${crypto.randomUUID().slice(0, 8)}`;
    const athleteIds = sql(
      `select string_agg(id::text, ',' order by id) from (${seedAthletes} limit 5) a`,
    ).split(",");
    const competitionId = sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Meeting Express', current_date + 10, current_date + 10) returning id`);
    const eveningId = sql(`insert into express_evenings (competition_id)
      values ('${competitionId}') returning id`);
    const events = DISCIPLINES.map((discipline, i) => {
      const eventId = sql(`
        with e as (
          insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
          values ('${competitionId}', '${slug}-${i}', '${discipline}', 'F',
                  now() + interval '10 days' + interval '15 minutes' * ${i + 1},
                  now() + interval '10 days')
          returning id
        ), s as (
          insert into entries (event_id, athlete_id)
          select e.id, a.id::uuid from e, unnest(array['${athleteIds.join("','")}']) as a(id)
        ), x as (
          insert into express_events (evening_id, event_id, position)
          select '${eveningId}', e.id, ${i + 1} from e
        )
        select id from e`);
      // The prices need the entries above: a second statement.
      sql(`insert into express_prices (evening_id, event_id, athlete_id, price)
        select '${eveningId}', '${eventId}', a.id::uuid, a.price
        from unnest(array['${athleteIds.join("','")}'], array[${PRICES.join(",")}]) as a(id, price)`);
      return { eventId, athleteIds };
    });
    sql(`insert into event_performances (event_id, athlete_id, status)
      values ('${events[0]!.eventId}', '${athleteIds[2]}', 'dns')`);
    sql(`update express_evenings set published_at = now(),
           lock_at = (select min(starts_at) from events where competition_id = '${competitionId}')
         where id = '${eveningId}'`);
    const visitor = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return {
      player: createSupabaseExpressTeamRepository(player.client, player.userId),
      other: createSupabaseExpressTeamRepository(other.client, other.userId),
      visitor: createSupabaseExpressTeamRepository(visitor, null),
      playerId: player.userId,
      eveningId,
      events,
      lock: async () => {
        // A published evening is frozen (its triggers): set aside for this statement only.
        sql(`begin; set local session_replication_role = replica;
          update express_evenings set lock_at = now() - interval '1 minute'
          where id = '${eveningId}'; commit;`);
      },
      enterPlaces: async (event, places) => {
        const { eventId } = events[event]!;
        sql(`delete from event_performances where event_id = '${eventId}' and status = 'ok';
          insert into event_performances (event_id, athlete_id, status, place, mark)
          select '${eventId}', a.id::uuid, 'ok', a.place, '10.00'
          from unnest(array['${places.map(([n]) => athleteIds[n - 1]).join("','")}'],
                      array[${places.map(([, place]) => place).join(",")}]) as a(id, place)`);
      },
      shareLeague: async () => {
        sql(`with l as (insert into leagues (name, owner_id)
              values ('Ligue ${slug}', '${player.userId}') returning id)
          insert into league_members (league_id, user_id, role)
          select id, '${player.userId}'::uuid, 'owner'::league_role from l
          union all select id, '${other.userId}'::uuid, 'member'::league_role from l`);
      },
      cancel: async (event) => {
        sql(`update events set status = 'finished', cancelled_at = now(), cancel_reason = 'weather'
          where id = '${events[event]!.eventId}'`);
      },
      restore: async () => {
        sql(`delete from leagues where name = 'Ligue ${slug}';
          delete from competitions where slug = '${slug}'`);
      },
    };
  });
} else {
  describe("Supabase Manager express team repository", () => {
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
