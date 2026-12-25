import { afterAll, describe, it } from "vitest";

import { NATIONAL_TEAM_DEFAULTS } from "@/domain/national-team";
import type { PickableAthlete } from "@/domain/national-team-picks";

import { sql } from "./contract/database";
import { nationalTeamRepositoryContract } from "./contract/national-team-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryNationalTeamStore,
  createSupabaseNationalSelectionRepository,
  createSupabaseNationalTeamRepository,
} from "./index";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const SIZE = { teamSize: 4, minPerGender: 1 };
const PEOPLE = ["Fa", "Fb", "Fc", "Fd", "Ma", "Mb"];

nationalTeamRepositoryContract("in-memory fake", async () => {
  const game = (opensInDays: number) => ({
    opensAt: inDays(opensInDays),
    rules: { ...NATIONAL_TEAM_DEFAULTS, ...SIZE, lockAt: inDays(30) },
  });
  const store = createInMemoryNationalTeamStore({
    competitions: { ouverte: game(-2), "a-venir": game(5) },
    athletes: PEOPLE.map((who): PickableAthlete => {
      const events = who === "Fa" ? ["200 m", "100 m"] : [];
      return {
        athleteId: crypto.randomUUID(),
        name: `${who} Démo`,
        gender: who.startsWith("F") ? "F" : "M",
        disciplines: events.map((name) => ({ name, family: "sprint" })),
      };
    }),
  });
  return {
    ana: store.session("ana"),
    bob: store.session("bob"),
    openSlug: "ouverte",
    soonSlug: "a-venir",
    tag: "Démo",
    lock: async () => store.lock("ouverte"),
    admin: store.admin(),
    notAdmin: store.admin(false),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  const tags: string[] = [];
  afterAll(() => {
    for (const tag of tags) {
      sql(`delete from competitions where slug like 'picks-%-${tag}'`);
      sql(`delete from athletes where slug like 'picks-%-${tag}'`);
    }
  });
  nationalTeamRepositoryContract("Supabase (local)", async () => {
    const [ana, bob, admin] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    await promoteToAdmin(admin);
    const tag = crypto.randomUUID().slice(0, 8);
    tags.push(tag);
    const openSlug = `picks-open-${tag}`;
    const soonSlug = `picks-soon-${tag}`;
    sql(`with c as (
        insert into competitions (slug, name, starts_on, ends_on)
        select s, 'Mondiaux ${tag}', current_date + 60, current_date + 69
        from unnest(array['${openSlug}', '${soonSlug}']) s returning id, slug
      )
      insert into national_team_games
        (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points,
         rare_bonus, rare_below_percent, rare_min_players, final_points, published_at)
      select id, current_date + case when slug = '${openSlug}' then -2 else 5 end,
             now() + interval '30 days', ${SIZE.teamSize}, ${SIZE.minPerGender}, 1, 2, 10, 50,
             '{8,7,6,5,4,3,2,1}', now() from c`);
    sql(`insert into athletes (slug, name, country_code, gender)
      select 'picks-' || lower(who) || '-${tag}', who || ' ${tag}', 'FRA', left(who, 1)
      from unnest(array['${PEOPLE.join("','")}']) who`);
    sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
      select id, d.name, d.main from athletes, (values ('100 m', false), ('200 m', true)) d(name, main)
      where slug = 'picks-fa-${tag}'`);
    return {
      ana: createSupabaseNationalTeamRepository(ana.client),
      bob: createSupabaseNationalTeamRepository(bob.client),
      admin: createSupabaseNationalSelectionRepository(admin.client),
      notAdmin: createSupabaseNationalSelectionRepository(bob.client),
      openSlug,
      soonSlug,
      tag,
      // A published game does not move: its guard is set aside, in one transaction.
      lock: async () => {
        sql(`alter table national_team_games disable trigger national_team_frozen;
          update national_team_games set lock_at = now() - interval '1 minute'
          where competition_id = (select id from competitions where slug = '${openSlug}');
          alter table national_team_games enable trigger national_team_frozen`);
      },
    };
  });
} else {
  describe("Supabase national team repository", () => {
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
