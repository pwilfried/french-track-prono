import { describe, it } from "vitest";

import { competitionDay } from "@/domain/competition";
import type { StoryFinalCounts } from "@/domain/evening-story";

import { createTestCompetition, sql } from "./contract/database";
import { eveningStoryContract } from "./contract/evening-story.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryEveningStoryStore, createSupabaseEveningStoryReader } from "./index";

eveningStoryContract("in-memory fake", async () => {
  const athlete = (
    athleteId: string,
    first: number,
    second: number,
    third: number,
    rank: 1 | 2 | 3 | null,
    withoutOdds = false,
  ) => ({
    athleteId,
    name: athleteId,
    countryCode: "FRA",
    first,
    second,
    third,
    rank,
    withoutOdds,
  });
  const open: StoryFinalCounts = {
    eventId: "open",
    slug: "open",
    discipline: "100 m",
    gender: "F",
    family: "sprint",
    startsAt: "2031-01-08T19:00:00Z",
    lockAt: "2031-01-08T19:00:00Z",
    locked: false,
    cancelled: false,
    finished: false,
    counts: null,
  };
  const locked: StoryFinalCounts = {
    ...open,
    eventId: "locked",
    slug: "locked",
    locked: true,
    finished: true,
    counts: {
      predictions: 2,
      exactPlaces: 4,
      perfect: 1,
      athletes: [
        athlete("a", 1, 1, 0, 1),
        athlete("b", 1, 1, 0, 2),
        athlete("c", 0, 0, 0, 3, true),
        athlete("d", 0, 0, 0, null),
      ],
      others: { first: 0, second: 0, third: 2 },
      challenge: { podium: ["b", "a", "c"], points: 5, players: 2, beatenBy: 1 },
    },
  };
  const store = createInMemoryEveningStoryStore({
    meeting: {
      "2031-01-08": { competitionName: "Meeting inventé", players: 2, finals: [locked, open] },
    },
  });
  return {
    admin: store.reader({ admin: true }),
    fan: store.reader({ admin: false }),
    competitionSlug: "meeting",
    day: "2031-01-08",
    lockedEventId: "locked",
    openEventId: "open",
    athleteIds: ["a", "b", "c", "d"],
  };
});

/** A player who counts: an invented address outside @example.test, whose accounts never do. */
const countedPlayer = () =>
  sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'story-${crypto.randomUUID()}@players.example') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, 'Story ${crypto.randomUUID().slice(0, 8)}', now() from u returning id`);

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  eveningStoryContract("Supabase (local)", async () => {
    const [admin, fan] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const [anna, bob] = [countedPlayer(), countedPlayer()];
    const { competitionSlug, events } = createTestCompetition({ open: 2 });
    const [locked, open] = [events[0]!, events[1]!];
    const [a, b, c, d] = locked.athleteIds as [string, string, string, string];
    sql(`update competitions set odds_enabled = true where slug = '${competitionSlug}'`);
    sql(`insert into event_odds (event_id, athlete_id, odds)
      select e.id, o.athlete::uuid, o.odds
      from events e, (values ('${a}', 2), ('${b}', 3), ('${d}', 4), (null, 6)) as o(athlete, odds)
      where e.id in ('${locked.eventId}', '${open.eventId}')`);
    // The fan's account is in @example.test: its prediction and its points do not count.
    sql(`insert into predictions (user_id, event_id, p1, p2, p3)
      select v.player::uuid, e.id, v.p1::uuid, v.p2::uuid, null
      from (values ('${anna}', '${a}', '${b}'), ('${bob}', '${b}', '${a}'),
                   ('${fan.userId}', '${a}', '${b}')) as v(player, p1, p2),
           events e where e.id in ('${locked.eventId}', '${open.eventId}')`);
    sql(`insert into frenchtrack_picks (event_id, p1, p2, p3, points, scored_at) values
      ('${locked.eventId}', '${b}', '${a}', '${c}', 5, now())`);
    sql(`update events set lock_at = now() - interval '1 minute' where id = '${locked.eventId}'`);
    sql(`insert into results (event_id, athlete_id, rank) values
      ('${locked.eventId}', '${a}', 1), ('${locked.eventId}', '${b}', 2),
      ('${locked.eventId}', '${c}', 3)`);
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
      select v.player::uuid, e.competition_id, e.id, 'prediction', v.points, 'prediction'
      from (values ('${anna}', 12), ('${bob}', 5), ('${fan.userId}', 12)) as v(player, points),
           events e where e.id = '${locked.eventId}'`);
    const startsAt = sql(`select to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      from events where id = '${locked.eventId}'`);
    return {
      admin: createSupabaseEveningStoryReader(admin.client),
      fan: createSupabaseEveningStoryReader(fan.client),
      competitionSlug,
      day: competitionDay(startsAt),
      lockedEventId: locked.eventId,
      openEventId: open.eventId,
      athleteIds: locked.athleteIds,
    };
  });
} else {
  describe("Supabase evening story reader", () => {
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
