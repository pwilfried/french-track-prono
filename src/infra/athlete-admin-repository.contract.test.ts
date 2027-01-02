import { describe, it } from "vitest";

import { athleteAdminRepositoryContract } from "./contract/athlete-admin-repository.contract";
import { sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryAthleteAdminStore, createSupabaseAthleteAdminRepository } from "./index";

athleteAdminRepositoryContract("in-memory fake", async () => {
  const store = createInMemoryAthleteAdminStore([
    {
      athleteId: "a1",
      slug: "inventee",
      name: "Inventée",
      countryCode: "USA",
      gender: "F",
      disciplines: [{ discipline: "100 m", isPrimary: true }],
      records: [],
      managerPrice: null,
      condition: "fit",
      wikidataStatus: "unknown",
      wikidataId: null,
      worldAthleticsStatus: "unknown",
      worldAthleticsId: null,
      suggestedDisciplines: [],
    },
  ]);
  return {
    athleteId: "a1",
    slug: "inventee",
    admin: store.session({ isAdmin: true }),
    player: store.session({ isAdmin: false }),
    addRecordGap: async (gap) =>
      store.addRecordGap("a1", {
        discipline: gap.discipline,
        kind: "pr",
        source: "wikidata",
        mark: gap.mark,
        date: gap.date,
        meeting: null,
        readAt: "2026-12-14T03:00:00.000Z",
        settled: null,
      }),
    addStartListSb: async ({ discipline, mark, date }) =>
      store.addRecord("a1", {
        discipline,
        kind: "sb",
        mark,
        date,
        meeting: null,
        source: "start_list",
        verified: false,
      }),
    addRace: async (level) => store.addRace("a1", level),
    proposeWorldAthleticsPage: async (page) =>
      store.proposeWorldAthleticsPage("a1", { ...page, countryCode: "USA" }),
    keepVariant: async (athleteId, name) => store.keepVariant(athleteId, name),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  athleteAdminRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const slug = `inventee-${crypto.randomUUID().slice(0, 8)}`;
    const athleteId = sql(`insert into athletes (slug, name, country_code, gender)
      values ('${slug}', 'Inventée', 'USA', 'F') returning id`);
    return {
      athleteId,
      slug,
      admin: createSupabaseAthleteAdminRepository(admin.client),
      player: createSupabaseAthleteAdminRepository(player.client),
      addRecordGap: async (gap) => {
        sql(`insert into athlete_record_gaps
          (athlete_id, discipline, kind, source, mark, mark_value, record_date)
          values ('${athleteId}', '${gap.discipline}', 'pr', 'wikidata', '${gap.mark}', ${gap.value}, '${gap.date}')`);
      },
      addStartListSb: async (record) => {
        sql(`insert into athlete_records
          (athlete_id, discipline, kind, mark, mark_value, record_date, source)
          values ('${athleteId}', '${record.discipline}', 'sb', '${record.mark}', ${record.value},
                  '${record.date}', 'start_list')`);
      },
      addRace: async (level) => {
        sql(`with meeting as (
            insert into race_history_meetings (name, held_on, race_level, source_kind)
            values ('Meeting ${slug} ${level}', '2025-06-01', '${level}', 'results') returning id)
          insert into race_history_entries (meeting_id, athlete_id, event)
          select id, '${athleteId}', '100m Women' from meeting`);
      },
      proposeWorldAthleticsPage: async (page) => {
        sql(`update athletes set world_athletics_status = 'to_review' where id = '${athleteId}'`);
        sql(`insert into athlete_world_athletics_candidates (athlete_id, world_athletics_id, name, country_code)
          values ('${athleteId}', '${page.worldAthleticsId}', '${page.name}', 'USA')`);
      },
      keepVariant: async (id, name) => {
        sql(`insert into athlete_name_variants (athlete_id, name) values ('${id}', '${name}')`);
      },
    };
  });
} else {
  describe("Supabase athlete admin repository", () => {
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
