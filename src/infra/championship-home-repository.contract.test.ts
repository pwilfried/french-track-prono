import { afterAll } from "vitest";

import type { ChampionshipHomeFacts } from "@/domain/championship-home";

import { championshipHomeRepositoryContract } from "./contract/championship-home-repository.contract";
import { sql } from "./contract/database";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryChampionshipHome, createSupabaseChampionshipHomeRepository } from "./index";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

championshipHomeRepositoryContract("in-memory fake", async () => {
  const facts: ChampionshipHomeFacts = {
    slug: "ouverte",
    name: "Mondiaux Démo",
    nationalTeam: { lockAt: inDays(30), picked: 1, size: 3, announcement: null, final: null },
    pentathlon: { lockAt: inDays(60), answered: 0, final: null },
  };
  let announced: ChampionshipHomeFacts = facts;
  return {
    player: { mine: () => createInMemoryChampionshipHome([announced]).mine() },
    slug: facts.slug,
    announce: async (hoursAgo) => {
      const fresh = hoursAgo < 48;
      announced = {
        ...facts,
        nationalTeam: fresh
          ? {
              ...facts.nationalTeam!,
              lockAt: inDays(-4),
              announcement: {
                at: inDays(-hoursAgo / 24),
                going: 1,
                points: 3,
                rank: 1,
                players: 1,
              },
            }
          : null,
      };
    },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  const tags: string[] = [];
  afterAll(() => {
    for (const tag of tags) {
      sql(`delete from competitions where slug = 'home-${tag}'`);
      sql(`delete from athletes where slug = 'home-${tag}'`);
    }
  });
  championshipHomeRepositoryContract("Supabase (local)", async () => {
    const player = await signedInPlayer(url, key);
    const tag = crypto.randomUUID().slice(0, 8);
    tags.push(tag);
    const slug = `home-${tag}`;
    const competition = `(select id from competitions where slug = '${slug}')`;
    sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Mondiaux ${tag}', current_date + 60, current_date + 69)`);
    sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
      values (${competition}, '${slug}', '100 m', 'F', now() + interval '60 days',
              now() + interval '60 days', 'final')`);
    sql(`insert into national_team_games
        (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points,
         rare_bonus, rare_below_percent, rare_min_players, final_points, published_at)
      values (${competition}, current_date - 9, now() + interval '30 days', 3, 1, 1, 2, 10, 50,
              '{8,7,6,5,4,3,2,1}', now())`);
    sql(`insert into pentathlons (competition_id, opens_on, published_at)
      values (${competition}, current_date - 9, now())`);
    sql(`insert into athletes (slug, name, country_code, gender)
      values ('${slug}', 'Ada ${tag}', 'FRA', 'F')`);
    sql(`insert into national_team_picks (competition_id, user_id, athlete_id)
      select ${competition}, '${player.userId}', id from athletes where slug = '${slug}'`);
    return {
      player: createSupabaseChampionshipHomeRepository(player.client),
      slug,
      announce: async (hoursAgo) => {
        // The lock has passed, then the real selection is published.
        sql(`alter table national_team_games disable trigger national_team_frozen;
          update national_team_games set lock_at = now() - interval '4 days'
          where competition_id = ${competition};
          alter table national_team_games enable trigger national_team_frozen`);
        sql(`insert into national_team_selections (competition_id, announced_on, published_at)
          values (${competition}, current_date - 3, now() - interval '${hoursAgo} hours')`);
        sql(`insert into national_team_selected (competition_id, athlete_id, rare, points)
          select ${competition}, id, true, 3 from athletes where slug = '${slug}'`);
      },
    };
  });
}
