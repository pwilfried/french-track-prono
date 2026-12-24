import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { rankingExclusionRepositoryContract } from "./contract/ranking-exclusion-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import {
  createInMemoryRankingExclusionStore,
  createSupabaseRankingExclusionRepository,
} from "./index";

rankingExclusionRepositoryContract("in-memory fake", async () => {
  const season = 2031;
  const store = createInMemoryRankingExclusionStore({
    players: { adm: "Arbitre", ana: "Ana Lyse", bob: "Bob Ine", max: "Max Imum" },
    admins: ["adm"],
    leagues: { L: ["ana", "bob"] },
    flags: [
      {
        leagueId: "L",
        leagueName: "Les copains",
        season,
        players: [
          { userId: "ana", pseudo: "Ana Lyse" },
          { userId: "bob", pseudo: "Bob Ine" },
        ],
        sameEvents: 3,
        events: 3,
        sameDay: true,
      },
    ],
  });
  return {
    season,
    leagueId: "L",
    leagueName: "Les copains",
    playerId: "ana",
    mateId: "bob",
    outsiderId: "max",
    pseudos: ["Ana Lyse", "Bob Ine"],
    admin: store.session("adm"),
    player: store.session("ana"),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  rankingExclusionRepositoryContract("Supabase (local)", async () => {
    const [admin, player, mate] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    await promoteToAdmin(admin);
    // A season of its own, far ahead: its events are still open.
    const season = 2040 + Math.floor(Math.random() * 60);
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const competitionId = sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('signaux-${tag}', 'Meeting signaux', '${season}-07-10', '${season}-07-12')
      returning id`);
    const leagueName = "Les copains";
    const leagueId = sql(`insert into leagues (name, owner_id)
      values ('${leagueName}', '${player.userId}') returning id`);
    sql(`insert into league_members (league_id, user_id, role)
         values ('${leagueId}', '${player.userId}', 'owner'), ('${leagueId}', '${mate.userId}', 'member')`);
    sql(`insert into league_competitions (league_id, competition_id)
         values ('${leagueId}', '${competitionId}')`);
    // Three events, the same podium posted by both at the same minute.
    sql(`with ev as (
           insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
           select '${competitionId}', 'signaux-' || n || '-${tag}', '100 m', 'F',
                  '${season}-07-10 18:00+00'::timestamptz + n * interval '1 hour',
                  '${season}-07-10 17:00+00'::timestamptz + n * interval '1 hour'
           from generate_series(1, 3) n returning id
         ), ath as (
           insert into athletes (slug, name, country_code, gender)
           select 'signaux-' || n || '-${tag}', 'Signal ' || n, 'FRA', 'F'
           from generate_series(1, 3) n returning id, slug
         ), en as (
           insert into entries (event_id, athlete_id) select ev.id, ath.id from ev, ath
           returning event_id
         )
         select count(*) from en`);
    sql(`insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
         select u, e.id, e.competition_id,
                (select id from athletes where slug = 'signaux-1-${tag}'),
                (select id from athletes where slug = 'signaux-2-${tag}'),
                (select id from athletes where slug = 'signaux-3-${tag}')
         from events e, unnest(array['${player.userId}', '${mate.userId}']::uuid[]) u
         where e.competition_id = '${competitionId}'`);
    sql(`update predictions set updated_at = date_trunc('minute', now())
         where competition_id = '${competitionId}'`);
    const pseudos = sql(`select string_agg(pseudo, '|' order by pseudo) from profiles
      where id in ('${player.userId}', '${mate.userId}')`).split("|");
    return {
      season,
      leagueId,
      leagueName,
      playerId: player.userId,
      mateId: mate.userId,
      outsiderId: admin.userId,
      pseudos: [...pseudos].sort((a, b) => a.localeCompare(b, "fr")),
      admin: createSupabaseRankingExclusionRepository(admin.client),
      player: createSupabaseRankingExclusionRepository(player.client),
    };
  });
} else {
  describe("Supabase ranking exclusion repository", () => {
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
