import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { fakeTestPlays, playTestJokers } from "./contract/league-plays";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { trophyRepositoryContract } from "./contract/trophy-repository.contract";
import {
  createInMemoryTrophyStore,
  createSupabaseLeagueJokerRepository,
  createSupabaseTrophyRepository,
} from "./index";

trophyRepositoryContract("in-memory fake", async () => {
  const season = 2031;
  const competition = { slug: "meeting-2031", endsOn: "2031-07-12" };
  const store = createInMemoryTrophyStore({
    players: { adm: "Arbitre", ana: "Ana Lyse", bob: "Bob Ine", max: "Max Imum" },
    admins: ["adm"],
    leagues: [["ana", "bob"]],
    facts: {
      [season]: {
        competitions: [competition],
        leagues: [
          {
            id: "L",
            name: "Les copains",
            members: [
              { userId: "ana", joinedAt: "2031-01-01T00:00:00.000Z" },
              { userId: "bob", joinedAt: "2031-01-02T00:00:00.000Z" },
            ],
            competitions: [{ ...competition, addedAt: null }],
            families: [],
            jokerPlays: fakeTestPlays("100m", "ana", "bob"),
          },
        ],
        manager: [],
        pentathlons: [
          { competitionId: "C", competitionName: "Meeting Trophées", winnerIds: ["ana"] },
        ],
        nationalTeams: [
          {
            competitionId: "C",
            competitionName: "Meeting Trophées",
            endsOn: "2031-07-12",
            winnerIds: ["ana"],
          },
        ],
      },
    },
  });
  return {
    season,
    playerId: "ana",
    playerPseudo: "Ana Lyse",
    adminId: "adm",
    adminPseudo: "Arbitre",
    mateId: "bob",
    leagueId: "L",
    leagueName: "Les copains",
    admin: store.session("adm"),
    player: store.session("ana"),
    mate: store.session("bob"),
    outsider: store.session("max"),
    eventId: "100m",
    rankingPlays: fakeTestPlays("100m", "ana", "bob"),
    pentathlonId: "C",
    pentathlonName: "Meeting Trophées",
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  trophyRepositoryContract("Supabase (local)", async () => {
    const [admin, player, mate, outsider] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    await promoteToAdmin(admin);
    // A season of its own, far ahead: no other test draws trophies in it.
    const season = 2040 + Math.floor(Math.random() * 60);
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const competitionId = sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('trophees-${tag}', 'Meeting Trophées', '${season}-07-10', '${season}-07-12')
      returning id`);
    const leagueName = "Les copains";
    const leagueId = sql(`insert into leagues (name, owner_id)
      values ('${leagueName}', '${player.userId}') returning id`);
    sql(`insert into league_members (league_id, user_id, role)
         values ('${leagueId}', '${player.userId}', 'owner'), ('${leagueId}', '${mate.userId}', 'member')`);
    sql(`insert into league_competitions (league_id, competition_id)
         values ('${leagueId}', '${competitionId}')`);
    const eventId =
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      values ('${competitionId}', '100m-${tag}', '100 m', 'F', '${season}-07-10 18:00+00',
              '${season}-07-10 17:00+00') returning id`);
    playTestJokers(leagueId, eventId, player.userId, mate.userId);
    sql(
      `insert into pentathlons (competition_id, opens_on) values ('${competitionId}', current_date - 2)`,
    );
    sql(`with q as (
        insert into bonus_questions (competition_id, position, label, answer_type, points)
        values ('${competitionId}', 1, 'Un record ?', 'yes_no', 1000) returning id
      )
      insert into bonus_answers (question_id, user_id, answer, points_awarded)
      select q.id, u.id::uuid, 'yes', u.points from q,
        (values ('${player.userId}', 1000), ('${mate.userId}', 0)) u(id, points)`);
    sql(`update pentathlons set published_at = now(), ranked_at = now()
      where competition_id = '${competitionId}'`);
    // « Ma sélection » of the same championship: a selected athlete, picked by the player only.
    sql(`insert into national_team_games
        (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
         rare_below_percent, rare_min_players, final_points, published_at)
      values ('${competitionId}', current_date - 9, now() - interval '1 day', 1, 0, 1, 2, 10, 50,
              '{8,7,6,5,4,3,2,1}', now())`);
    const athleteId = sql(`insert into athletes (slug, name, country_code, gender)
      values ('trophees-${tag}', 'Trophée ${tag}', 'FRA', 'F') returning id`);
    sql(`insert into national_team_picks (competition_id, user_id, athlete_id)
      values ('${competitionId}', '${player.userId}', '${athleteId}')`);
    sql(`insert into national_team_selections (competition_id, announced_on)
      values ('${competitionId}', current_date)`);
    sql(`insert into national_team_selected (competition_id, athlete_id, rare, points)
      values ('${competitionId}', '${athleteId}', false, 1)`);
    const playerPseudo = sql(`select pseudo from profiles where id = '${player.userId}'`);
    const adminPseudo = sql(`select pseudo from profiles where id = '${admin.userId}'`);
    return {
      season,
      playerId: player.userId,
      playerPseudo,
      adminId: admin.userId,
      adminPseudo,
      mateId: mate.userId,
      leagueId,
      leagueName,
      admin: createSupabaseTrophyRepository(admin.client),
      player: createSupabaseTrophyRepository(player.client),
      mate: createSupabaseTrophyRepository(mate.client),
      outsider: createSupabaseTrophyRepository(outsider.client),
      eventId,
      rankingPlays: await createSupabaseLeagueJokerRepository(admin.client).plays(leagueId),
      pentathlonId: competitionId,
      pentathlonName: "Meeting Trophées",
    };
  });
} else {
  describe("Supabase trophy repository", () => {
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
