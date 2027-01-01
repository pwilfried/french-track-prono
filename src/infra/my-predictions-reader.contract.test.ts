import { describe, it } from "vitest";

import { addTestHeat, createTestCompetition, joinTestLeague, sql } from "./contract/database";
import type { EventStatus } from "@/domain/event";

import {
  myPredictionsReaderContract,
  type WorldEvent,
} from "./contract/my-predictions-reader.contract";
import { signedInPlayer } from "./contract/test-player";
import type { FakeMyEvent } from "./in-memory/my-predictions-reader";
import { createInMemoryMyPredictionsStore, createSupabaseMyPredictionsReader } from "./index";

myPredictionsReaderContract("in-memory fake", async () => {
  const hour = 3_600_000;
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const athleteIds = ["a1", "a2", "a3", "a4"];
  const event = (id: string, lockIn: number, ranks: number[] = []) => ({
    eventId: id,
    eventSlug: id,
    competitionSlug: "test-meeting",
    competitionName: "Test",
    discipline: "100 m",
    gender: "F" as const,
    family: "sprint" as const,
    startsAt: at(lockIn),
    lockAt: at(lockIn),
    athletes: athleteIds.map((athleteId, i) => ({
      athleteId,
      name: `Athlète ${i + 1}`,
      ...(ranks[i] ? { rank: ranks[i] } : {}),
    })),
  });
  const world = (id: string): WorldEvent => ({ eventId: id, athleteIds });
  const podium = { first: "a1", second: "a2", third: "a3" };
  const events: FakeMyEvent[] = [
    event("to-do", hour),
    event("placed", hour),
    event("scored", -hour, [2, 1, 0, 3]),
    { ...event("heat", hour), final: false },
  ];
  const store = createInMemoryMyPredictionsStore({
    events,
    predictions: [
      ...["placed", "scored"].map((eventId) => ({ userId: "me", eventId, podium })),
      ...["to-do", "placed", "scored"].map((eventId) => ({ userId: "them", eventId, podium })),
    ],
    scores: [
      {
        userId: "me",
        eventId: "scored",
        points: 7,
        reasons: [
          { kind: "on_podium", slot: 1 },
          { kind: "on_podium", slot: 2 },
        ],
      },
    ],
    jokers: [{ userId: "me", eventId: "placed", kind: "double" }],
    leagues: [{ userId: "me", name: "Ligue de test", competitionSlugs: ["test-meeting"] }],
  });
  return {
    competitionSlug: "test-meeting",
    myId: "me",
    mine: store.reader("me"),
    theirs: store.reader("them"),
    toDo: world("to-do"),
    placed: world("placed"),
    scored: world("scored"),
    myLeagueName: "Ligue de test",
    // The fake holds the names a card shows: whoever left keeps theirs.
    withdraw: () => {},
    async addHeat(id) {
      const heat: { status: EventStatus } = { status: "upcoming" };
      (events.find((e) => e.eventId === id)!.previousRounds ??= []).push(heat);
      return {
        async run() {
          heat.status = "finished";
        },
      };
    },
    async emptyStartList(id) {
      events.find((e) => e.eventId === id)!.athletes = [];
    },
    async cancel(id) {
      events.find((e) => e.eventId === id)!.cancellation = { reason: "weather", note: null };
    },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  myPredictionsReaderContract("Supabase (local)", async () => {
    const [me, them] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    const { competitionSlug, events } = createTestCompetition({ open: 3 });
    const [toDo, placed, scored] = [events[0]!, events[1]!, events[2]!];
    const podium = (userId: string, e: WorldEvent) => {
      const [a, b, c] = e.athleteIds;
      return `('${userId}', '${e.eventId}', '${a}', '${b}', '${c}')`;
    };
    sql(`insert into predictions (user_id, event_id, p1, p2, p3) values
      ${podium(me.userId, placed)}, ${podium(me.userId, scored)},
      ${podium(them.userId, toDo)}, ${podium(them.userId, placed)}, ${podium(them.userId, scored)}`);
    // A « Double » on my open podium, in a league of mine.
    joinTestLeague(me.userId, competitionSlug);
    const leagueId = sql(
      `select league_id from league_members where user_id = '${me.userId}' limit 1`,
    );
    sql(`insert into league_jokers (league_id, kind) values ('${leagueId}', 'double')
         on conflict do nothing`);
    sql(`insert into league_joker_plays (league_id, user_id, event_id, kind)
         values ('${leagueId}', '${me.userId}', '${placed.eventId}', 'double')`);
    // The scored final: locked, its result, my points (as the admin's computation writes them).
    const [a, b, , d] = scored.athleteIds;
    sql(`update events set lock_at = now() - interval '1 minute', starts_at = now()
         where id = '${scored.eventId}'`);
    sql(`insert into results (event_id, athlete_id, rank) values
      ('${scored.eventId}', '${b}', 1), ('${scored.eventId}', '${a}', 2), ('${scored.eventId}', '${d}', 3)`);
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
      select '${me.userId}', e.competition_id, e.id, 'prediction', 7, 'prediction',
             '{"reasons":[{"kind":"on_podium","slot":1},{"kind":"on_podium","slot":2}]}'::jsonb
      from events e where e.id = '${scored.eventId}'`);
    return {
      competitionSlug,
      myId: me.userId,
      mine: createSupabaseMyPredictionsReader(me.client),
      theirs: createSupabaseMyPredictionsReader(them.client),
      toDo,
      placed,
      scored,
      myLeagueName: "Ligue de test",
      withdraw: (eventId, athleteId) => {
        sql(`delete from entries where event_id = '${eventId}' and athlete_id = '${athleteId}'`);
        sql(`insert into entry_withdrawals (event_id, athlete_id)
          values ('${eventId}', '${athleteId}')`);
      },
      async addHeat(id) {
        const heat = addTestHeat(id);
        return { run: async () => heat.run() };
      },
      async emptyStartList(id) {
        sql(`delete from predictions where event_id = '${id}'`);
        sql(`delete from entries where event_id = '${id}'`);
      },
      async cancel(id) {
        sql(`update events set status = 'finished', cancelled_at = now(), cancel_reason = 'weather'
             where id = '${id}'`);
      },
    };
  });
} else {
  describe("Supabase « Mes pronos » reader", () => {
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
