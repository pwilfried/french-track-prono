import { afterAll, describe, expect, it } from "vitest";

import { nationalTeamAdminRepositoryContract } from "./contract/national-team-admin-repository.contract";
import { sql } from "./contract/database";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryNationalTeamAdminStore,
  createSupabaseNationalTeamAdminRepository,
} from "./index";

const startsOn = new Date(Date.now() + 80 * 86_400_000).toISOString().slice(0, 10);
const fake = (french = { women: 40, men: 33 }) =>
  createInMemoryNationalTeamAdminStore({
    admins: ["adm"],
    competitions: { "mondiaux-equipe": startsOn },
    french,
  });

nationalTeamAdminRepositoryContract("in-memory fake", async () => {
  const store = fake();
  return {
    admin: store.session("adm"),
    player: store.session("ana"),
    competitionSlug: "mondiaux-equipe",
  };
});

// The same refusals of the database are tested in pgTAP: the athletes there are shared.
describe("in-memory national team store", () => {
  it("refuses to publish with too few French athletes", async () => {
    const admin = fake({ women: 1, men: 0 }).session("adm");
    await admin.save("mondiaux-equipe", {
      opensOn: new Date().toISOString().slice(0, 10),
      lockAt: new Date(Date.now() + 40 * 86_400_000).toISOString(),
      teamSize: 2,
      minPerGender: 1,
      selectionPoints: 1,
      rareBonus: 2,
      rareBelowPercent: 10,
      rareMinPlayers: 50,
      finalPoints: [8, 7, 6, 5, 4, 3, 2, 1],
    });
    await expect(admin.publish("mondiaux-equipe")).rejects.toMatchObject({
      code: "NATIONAL_TEAM_TOO_FEW_FRENCH",
    });
  });
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  const slugs: string[] = [];
  afterAll(() => {
    for (const slug of slugs) {
      sql(`delete from competitions where slug = '${slug}'`);
      sql(`delete from athletes where slug like '${slug}-%'`);
    }
  });
  nationalTeamAdminRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const slug = `mondiaux-equipe-${crypto.randomUUID().slice(0, 8)}`;
    slugs.push(slug);
    sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Mondiaux Équipe', '${startsOn}', '${startsOn}')`);
    sql(`insert into athletes (slug, name, country_code, gender)
      values ('${slug}-f', 'Éléa Équipe', 'FRA', 'F'), ('${slug}-m', 'Tom Équipe', 'FRA', 'M')`);
    return {
      admin: createSupabaseNationalTeamAdminRepository(admin.client),
      player: createSupabaseNationalTeamAdminRepository(player.client),
      competitionSlug: slug,
    };
  });
} else {
  describe("Supabase national team admin repository", () => {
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
