import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { wikidataAthleteStoreContract } from "./contract/wikidata-athlete-store.contract";
import { createInMemoryWikidataAthleteStore, createSupabaseWikidataAthleteStore } from "./index";

wikidataAthleteStoreContract("in-memory fake", async () => {
  const person = (athleteId: string) => ({
    athleteId,
    name: "Inventé",
    countryCode: "FRA",
    gender: "M" as const,
  });
  const pr = (discipline: string, value: number, verified: boolean) => ({
    athleteId: "linked",
    discipline,
    kind: "pr" as const,
    mark: String(value),
    value,
    date: null,
    meeting: null,
    verified,
    source: verified ? ("admin" as const) : null,
  });
  return {
    store: createInMemoryWikidataAthleteStore({
      athletes: [
        person("unknown"),
        { ...person("absent"), status: "absent" },
        { ...person("linked"), status: "linked", wikidataId: "Q42" },
      ],
      records: [
        pr("100 m", 10.3, true),
        pr("200 m", 20.9, false),
        { ...pr("400 m", 45, false), source: "world_athletics" as const },
      ],
    }),
    unknownId: "unknown",
    absentId: "absent",
    linkedId: "linked",
    linkedItem: "Q42",
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  wikidataAthleteStoreContract("Supabase (local)", async () => {
    const admin = await signedInPlayer(url, key);
    await promoteToAdmin(admin);
    const tag = crypto.randomUUID().slice(0, 8);
    const insert = (suffix: string, extra = "", values = "") =>
      sql(`insert into athletes (slug, name, country_code, gender${extra})
        values ('wikidata-${suffix}-${tag}', 'Inventé', 'FRA', 'M'${values}) returning id`);
    const linkedItem = `Q${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const unknownId = insert("unknown");
    const absentId = insert("absent", ", wikidata_status", ", 'absent'");
    const linkedId = insert(
      "linked",
      ", wikidata_status, wikidata_id",
      `, 'linked', '${linkedItem}'`,
    );
    sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, verified, source)
      values ('${linkedId}', '100 m', 'pr', '10.30', 10.3, true, 'admin'),
             ('${linkedId}', '200 m', 'pr', '20.90', 20.9, false, null),
             ('${linkedId}', '400 m', 'pr', '45.00', 45, false, 'world_athletics')`);
    return {
      store: createSupabaseWikidataAthleteStore(admin.client),
      unknownId,
      absentId,
      linkedId,
      linkedItem,
    };
  });
} else {
  describe("Supabase Wikidata athlete store", () => {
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
