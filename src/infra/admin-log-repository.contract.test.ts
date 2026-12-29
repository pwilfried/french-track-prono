import { describe, it } from "vitest";

import { adminLogRepositoryContract, MERGED } from "./contract/admin-log-repository.contract";
import { createTestCompetition, sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryAdminLogStore,
  createSupabaseAdminLogRepository,
  createSupabaseAthleteAdminRepository,
  createSupabaseStartListRepository,
} from "./index";

adminLogRepositoryContract("in-memory fake", async () => {
  const store = createInMemoryAdminLogStore();
  const eventIds: [string, string] = [crypto.randomUUID(), crypto.randomUUID()];
  let clock = Date.parse("2026-09-12T20:00:00Z");
  return {
    adminId: "admin-1",
    adminPseudo: "Admin",
    eventIds,
    act: async (eventId) => {
      store.record({
        id: crypto.randomUUID(),
        at: new Date((clock += 1000)).toISOString(),
        kind: "set_start_list",
        admin: { id: "admin-1", pseudo: "Admin" },
        event: { id: eventId, slug: eventId, discipline: "100 m", gender: "F" },
        size: 4,
        before: null,
        after: null,
        reason: null,
        reversible: false,
        undoes: null,
        undoneBy: null,
        merged: null,
      });
    },
    actReversible: async () => {
      store.record({
        id: crypto.randomUUID(),
        at: new Date((clock += 1000)).toISOString(),
        kind: "set_rule",
        admin: { id: "admin-1", pseudo: "Admin" },
        event: null,
        size: 0,
        before: { wrong_place: 3 },
        after: { wrong_place: 3 },
        reason: null,
        reversible: true,
        undoes: null,
        undoneBy: null,
        merged: null,
      });
    },
    actMerge: async () => {
      store.record({
        id: crypto.randomUUID(),
        at: new Date((clock += 1000)).toISOString(),
        kind: "edit_athlete",
        admin: { id: "admin-1", pseudo: "Admin" },
        event: null,
        size: 0,
        before: null,
        after: null,
        reason: null,
        reversible: false,
        undoes: null,
        undoneBy: null,
        merged: MERGED,
      });
    },
    admin: store.session({ isAdmin: true, admin: { id: "admin-1", pseudo: "Admin" } }),
    player: store.session({ isAdmin: false }),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  adminLogRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const { events } = createTestCompetition({ open: 2 });
    const startLists = createSupabaseStartListRepository(admin.client);
    return {
      adminId: admin.userId,
      adminPseudo: sql(`select pseudo from profiles where id = '${admin.userId}'`),
      eventIds: [events[0]!.eventId, events[1]!.eventId],
      act: async (eventId) => {
        const event = events.find((e) => e.eventId === eventId)!;
        const outcome = await startLists.replace(
          eventId,
          event.athleteIds.map((athleteId) => ({ athleteId, seasonBest: null })),
          [],
        );
        if (outcome !== "saved") throw new Error(`could not act: ${outcome}`);
      },
      // A value of the scale set to itself: logged and reversible, and no other test sees it.
      actReversible: async () => {
        const value = Number(sql(`select value from scoring_rules where key = 'wrong_place'`));
        const { error } = await admin.client.rpc("admin_set_scoring_rule", {
          p_key: "wrong_place",
          p_value: value,
        });
        if (error) throw new Error(`could not act: ${error.code}`);
      },
      actMerge: async () => {
        const athlete = (country: string, birthDate: string) =>
          sql(`insert into athletes (slug, name, country_code, gender, birth_date)
            values ('contract-merge-${crypto.randomUUID()}', '${MERGED.name}', '${country}', 'F', ${birthDate})
            returning id`);
        const lost = athlete("BEL", "'2001-02-03'");
        const kept = athlete("FRA", "null");
        sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
          values ('${lost}', '800 m', true), ('${lost}', '1500 m', false)`);
        sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value)
          values ('${lost}', '800 m', 'pr', '1:59.10', 119.1)`);
        const outcome = await createSupabaseAthleteAdminRepository(admin.client).merge(lost, kept);
        sql(`delete from athletes where id in ('${lost}', '${kept}')`);
        if (typeof outcome !== "object") throw new Error(`could not act: ${outcome}`);
      },
      admin: createSupabaseAdminLogRepository(admin.client),
      player: createSupabaseAdminLogRepository(player.client),
    };
  });
} else {
  describe("Supabase admin log repository", () => {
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
