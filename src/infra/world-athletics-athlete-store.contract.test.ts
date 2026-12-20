import { createClient } from "@supabase/supabase-js";
import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { worldAthleticsAthleteStoreContract } from "./contract/world-athletics-athlete-store.contract";
import {
  createInMemoryWorldAthleticsAthleteStore,
  createSupabaseWorldAthleticsAthleteStore,
  type InMemorySurfaceRecord,
} from "./index";

worldAthleticsAthleteStoreContract("in-memory fake", async () => {
  const pr = (discipline: string, mark: string, source: InMemorySurfaceRecord["source"]) => ({
    athleteId: "linked",
    discipline,
    kind: "pr" as const,
    surface: "outdoor" as const,
    mark,
    value: Number(mark),
    date: "2026-05-01",
    meeting: null,
    verified: source === "admin",
    source,
  });
  const store = createInMemoryWorldAthleticsAthleteStore({
    athletes: [
      { athleteId: "unknown", name: "Inventé", countryCode: "FRA" },
      {
        athleteId: "linked",
        name: "Inventée",
        countryCode: "FRA",
        disciplines: ["100 m"],
        status: "linked",
        worldAthleticsId: "14000002",
      },
    ],
    records: [
      pr("100 m", "10.30", "admin"),
      pr("200 m", "20.90", "wikidata"),
      pr("400 m", "45.00", "results"),
    ],
  });
  return {
    store,
    unknownId: "unknown",
    linkedId: "linked",
    linkedPage: "14000002",
    records: async (athleteId) =>
      store
        .records()
        .filter((r) => r.athleteId === athleteId)
        .map((r) => `${r.discipline}|${r.kind}|${r.surface}|${r.mark}|${r.source}`)
        .sort(),
    gaps: async (athleteId) =>
      store
        .gaps()
        .filter((g) => g.athleteId === athleteId)
        .map((g) => `${g.discipline}|${g.kind}|${g.surface}|${g.mark}`)
        .sort(),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI). The
// admin_wa_save_* functions are for the service_role only: the client carries its key.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (url && serviceKey) {
  worldAthleticsAthleteStoreContract("Supabase (local)", async () => {
    const service = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const tag = crypto.randomUUID().slice(0, 8);
    const page = String(8_000_000_000 + Math.floor(Math.random() * 999_999_999));
    const insert = (suffix: string, extra = "", values = "") =>
      sql(`insert into athletes (slug, name, country_code, gender${extra})
        values ('wa-${suffix}-${tag}', 'Inventé', 'FRA', 'M'${values}) returning id`);
    const unknownId = insert("unknown");
    const linkedId = insert(
      "linked",
      ", world_athletics_status, world_athletics_id",
      `, 'linked', '${page}'`,
    );
    sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
      values ('${linkedId}', '100 m', true)`);
    sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, verified, source)
      values ('${linkedId}', '100 m', 'pr', '10.30', 10.3, '2026-05-01', true, 'admin'),
             ('${linkedId}', '200 m', 'pr', '20.90', 20.9, '2026-05-01', false, 'wikidata'),
             ('${linkedId}', '400 m', 'pr', '45.00', 45.0, '2026-05-01', false, 'results')`);
    const rows = (statement: string) => {
      const line = sql(statement);
      return line === "" ? [] : line.split(";");
    };
    return {
      store: createSupabaseWorldAthleticsAthleteStore(service),
      unknownId,
      linkedId,
      linkedPage: page,
      records: async (athleteId) =>
        rows(`select string_agg(concat_ws('|', discipline, kind, surface, mark, source), ';'
                order by discipline, kind, surface)
              from athlete_records where athlete_id = '${athleteId}'`),
      gaps: async (athleteId) =>
        rows(`select string_agg(concat_ws('|', discipline, kind, surface, mark), ';'
                order by discipline, kind, surface)
              from athlete_record_gaps where athlete_id = '${athleteId}'`),
    };
  });
} else {
  describe("Supabase World Athletics athlete store", () => {
    const message = "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set";
    if (process.env.REQUIRE_SUPABASE_TESTS) {
      it("has a local Supabase configured", () => {
        throw new Error(message);
      });
    } else {
      it.skip(`is skipped: ${message}`, () => {});
    }
  });
}
