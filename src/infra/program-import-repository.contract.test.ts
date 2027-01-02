import { describe, it } from "vitest";

import { programImportRepositoryContract } from "./contract/program-import-repository.contract";
import { seedAthletes, sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryProgramImportStore,
  createSupabaseAthleteAdminRepository,
  createSupabaseProgramImportRepository,
} from "./index";

programImportRepositoryContract("in-memory fake", async () => {
  const store = createInMemoryProgramImportStore([
    { athleteId: "a1", name: "Connu Contrat", countryCode: "FRA" },
  ]);
  const competition = `pdf-${crypto.randomUUID().slice(0, 8)}`;
  store.addCompetition(competition);
  store.addCompetition(`${competition}-in`, "indoor");
  return {
    admin: store.session({ isAdmin: true }),
    player: store.session({ isAdmin: false }),
    competition,
    indoorCompetition: `${competition}-in`,
    athleteId: "a1",
    spellings: async (id) => store.catalogue().find((a) => a.athleteId === id)?.variants ?? [],
    predict: async (slug, athleteId) => store.predict(slug, athleteId),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  programImportRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const competition = `pdf-${crypto.randomUUID().slice(0, 8)}`;
    sql(`insert into competitions (slug, name, starts_on, ends_on, is_draft, venue) values
         ('${competition}', 'Test ${competition}', '2099-06-28', '2099-06-28', true, 'outdoor'),
         ('${competition}-in', 'Salle ${competition}', '2099-06-28', '2099-06-28', true, 'indoor')`);
    const athleteId = sql(`select id from athletes
      where gender = 'M' and id in (${seedAthletes}) order by id limit 1`);
    return {
      admin: createSupabaseProgramImportRepository(admin.client),
      player: createSupabaseProgramImportRepository(player.client),
      competition,
      indoorCompetition: `${competition}-in`,
      athleteId,
      spellings: async (id) => {
        const athletes = await createSupabaseAthleteAdminRepository(admin.client).list();
        return athletes.find((a) => a.athleteId === id)?.variants ?? [];
      },
      // The podium is written directly: the lock rules of a prediction are not what is tested.
      predict: async (slug, athleteId) =>
        void sql(`begin;
          set local session_replication_role = replica;
          with e as (select id, competition_id from events where slug = '${slug}'),
          others as (select en.athlete_id from entries en join e on e.id = en.event_id
                     where en.athlete_id <> '${athleteId}' limit 2)
          insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
          select '${player.userId}', e.id, e.competition_id, '${athleteId}',
                 (select athlete_id from others limit 1),
                 (select athlete_id from others offset 1 limit 1)
          from e;
          commit;`),
    };
  });
} else {
  describe("Supabase program import repository", () => {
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
