import { describe, it } from "vitest";

import { createTestCompetition, sql } from "./contract/database";
import { leagueJokerContract } from "./contract/league-joker.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import type { CatalogueJoker } from "@/application/league-jokers";
import { PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";

import { createInMemoryLeagueJokerStore, createSupabaseLeagueJokerRepository } from "./index";

/** Not a joker of the game: only the stop of a joker plays with it. */
const SPARE = "contract_stop" as PredictionJoker;

leagueJokerContract("in-memory fake", async () => {
  const catalogue = PREDICTION_JOKERS.map((joker): CatalogueJoker => ({ joker, active: true }));
  let later = 0;
  const events: { id: string; lockAt: string; national?: boolean }[] = ["e1", "e2", "e3"].map(
    (id) => ({ id, lockAt: new Date(Date.now() + 3_600_000).toISOString() }),
  );
  const podium = { first: "a", second: "b", third: "c" };
  const league = {
    id: "amis",
    members: ["anna", "bob"],
    ownerId: "anna",
    jokers: [...PREDICTION_JOKERS] as string[],
    events: ["e1", "e2", "e3"],
  };
  const podiums = Object.fromEntries(
    ["e1", "e2", "e3"].map((id) => [id, [{ userId: "anna", podium }]]),
  );
  const store = createInMemoryLeagueJokerStore({
    catalogue: { predictions: catalogue, manager: [] },
    now: () => new Date(Date.now() + later),
    leagues: [league],
    events,
    podiums,
    counted: ["amis:anna:e1", "amis:anna:e2"],
  });
  return {
    leagueId: "amis",
    annaId: "anna",
    bobId: "bob",
    first: "e1",
    second: "e2",
    third: "e3",
    anna: store.session({ userId: "anna" }),
    bob: store.session({ userId: "bob" }),
    cleo: store.session({ userId: "cleo" }),
    admin: store.session({ userId: "ada", isAdmin: true }),
    lock: (id) => {
      events.find((e) => e.id === id)!.lockAt = new Date(Date.now() - 60_000).toISOString();
    },
    national: () => {
      for (const e of events) e.national = true;
    },
    crowd: (eventId, count) => {
      for (let i = 0; i < count; i++) {
        const userId = `crowd-${league.members.length}`;
        league.members.push(userId);
        podiums[eventId]!.push({ userId, podium });
      }
    },
    spare: {
      joker: SPARE,
      add: () => {
        catalogue.push({ joker: SPARE, active: true, activatedAt: "2026-10-01T08:00:00Z" });
        league.jokers.push(SPARE);
      },
      drop: () => {
        catalogue.pop();
        league.jokers.pop();
      },
      forward: () => {
        later += 10_000;
      },
    },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  let admin: ReturnType<typeof signedInPlayer> | undefined;
  leagueJokerContract("Supabase (local)", async () => {
    const [anna, bob, cleo] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    // One admin for the file: the second factor takes a moment to set up.
    admin ??= signedInPlayer(url, key).then(async (player) => {
      await promoteToAdmin(player);
      return player;
    });
    const { client: adminClient } = await admin;
    const { competitionSlug, events } = createTestCompetition({ open: 3 });
    for (const event of events) {
      const [p1, p2, p3] = event.athleteIds;
      sql(`insert into predictions (user_id, event_id, p1, p2, p3)
        values ('${anna.userId}', '${event.eventId}', '${p1}', '${p2}', '${p3}')`);
    }
    const leagueId = sql(`with l as (
        insert into leagues (name, owner_id) values ('Amis', '${anna.userId}') returning id
      ), m as (
        insert into league_members (league_id, user_id, role)
        select id, '${anna.userId}'::uuid, 'owner'::league_role from l
        union all select id, '${bob.userId}'::uuid, 'member'::league_role from l
      ), c as (
        insert into league_competitions (league_id, competition_id)
        select l.id, c.id from l, competitions c where c.slug = '${competitionSlug}'
      )
      select id from l`).trim();
    sql(`insert into league_predictions (league_id, user_id, event_id) values
      ('${leagueId}', '${anna.userId}', '${events[0]!.eventId}'),
      ('${leagueId}', '${anna.userId}', '${events[1]!.eventId}')`);
    return {
      leagueId,
      annaId: anna.userId,
      bobId: bob.userId,
      first: events[0]!.eventId,
      second: events[1]!.eventId,
      third: events[2]!.eventId,
      anna: createSupabaseLeagueJokerRepository(anna.client),
      bob: createSupabaseLeagueJokerRepository(bob.client),
      cleo: createSupabaseLeagueJokerRepository(cleo.client),
      admin: createSupabaseLeagueJokerRepository(adminClient),
      lock: (eventId) =>
        sql(`update events set lock_at = now() - interval '1 minute' where id = '${eventId}'`),
      national: () =>
        sql(`update competitions set scope = 'france' where slug = '${competitionSlug}'`),
      crowd: (eventId, count) =>
        sql(`with u as (
            insert into auth.users (id, email)
            select id, 'crowd-' || id || '@example.test'
            from (select gen_random_uuid() as id from generate_series(1, ${count})) g
            returning id
          ), p as (
            insert into profiles (id, pseudo, age_confirmed_at)
            select id, 'Crowd ' || left(id::text, 8), now() from u returning id
          ), m as (
            insert into league_members (league_id, user_id, role)
            select '${leagueId}', id, 'member'::league_role from p returning user_id
          )
          insert into predictions (user_id, event_id, p1, p2, p3)
          select m.user_id, e.id, a[1], a[2], a[3]
          from m, events e, lateral (
            select array[p.p1, p.p2, p.p3] a from predictions p
            where p.event_id = e.id and p.user_id = '${anna.userId}'
          ) x
          where e.id = '${eventId}'`),
      spare: {
        joker: SPARE,
        add: () => {
          sql(`insert into jokers (game, kind, position) values ('predictions', '${SPARE}', 99)`);
          sql(`insert into league_jokers (league_id, kind) values ('${leagueId}', '${SPARE}')`);
        },
        // The leagues other tests made meanwhile received it too.
        drop: () => {
          sql(`delete from joker_cuts where kind = '${SPARE}'`);
          sql(`delete from announcements where kind = 'joker' and title = 'Retiré'`);
          sql(`delete from league_jokers where kind = '${SPARE}'`);
          sql(`delete from jokers where kind = '${SPARE}'`);
        },
        forward: () => sql(`update joker_cuts set cut_at = now() where kind = '${SPARE}'`),
      },
    };
  });
} else {
  describe("Supabase league joker repository", () => {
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
