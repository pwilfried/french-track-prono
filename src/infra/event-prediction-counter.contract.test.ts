import { eventPredictionCounterContract } from "./contract/event-prediction-counter.contract";
import { createTestCompetition, sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryEventPredictionCounter,
  createSupabaseEventPredictionCounter,
} from "./index";

eventPredictionCounterContract("in-memory fake", async () => {
  const predictions = new Map([["two", 2]]);
  return {
    admin: createInMemoryEventPredictionCounter(predictions, { admin: true }),
    fan: createInMemoryEventPredictionCounter(predictions, { admin: false }),
    withTwo: "two",
    withNone: "none",
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  eventPredictionCounterContract("Supabase (local)", async () => {
    const [admin, fan] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const { events } = createTestCompetition({ open: 2 });
    const [two, none] = [events[0]!, events[1]!];
    const [a, b, c] = two.athleteIds as [string, string, string];
    sql(`insert into predictions (user_id, event_id, p1, p2, p3) values
      ('${admin.userId}', '${two.eventId}', '${a}', '${b}', '${c}'),
      ('${fan.userId}', '${two.eventId}', '${b}', '${a}', '${c}')`);
    return {
      admin: createSupabaseEventPredictionCounter(admin.client),
      fan: createSupabaseEventPredictionCounter(fan.client),
      withTwo: two.eventId,
      withNone: none.eventId,
    };
  });
}
