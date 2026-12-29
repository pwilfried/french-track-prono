import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  JoinOutcome,
  ManagerLeagueRepository,
  SeasonCompetition,
} from "@/application/manager-leagues";
import { competitionVenue } from "@/domain/competition";
import { isManagerJoker } from "@/domain/manager-jokers";
import { seasonFormat } from "@/domain/manager-league";
import type { ManagerRules } from "@/domain/manager-rules";
import { outfitOf } from "@/domain/outfit";

import { throwIfSuspended } from "./suspended-player";

type LeagueRow = {
  id: string;
  name: string;
  is_public: boolean;
  invite_code: string;
  owner_id: string;
  player_target: number;
};

type MercatoRow = {
  mercato_starts_at: string | null;
  mercato_opened_at: string | null;
  mercato_closed_at: string | null;
  round_mode: "auto" | "custom";
  season_legs: 1 | 2 | null;
  empty_teams: number;
};

/** The format the database planned for a league (#2100): its players over its competitions. */
const plannedSeason = (row: { player_target: number; competition_count: number }) =>
  seasonFormat(row.player_target, row.competition_count);

const iso = (time: string | null) => (time === null ? null : new Date(time).toISOString());

type CompetitionRow = {
  competition_id: string;
  name: string;
  first_event_at: string;
  city: string | null;
  scope: string;
  venue: string | null;
  level: string | null;
};

/** The competitions a function answered, first one first. */
function competitions(result: { data: unknown; error: unknown }): SeasonCompetition[] {
  if (result.error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
  return (result.data as CompetitionRow[]).map((row) => ({
    id: row.competition_id,
    name: row.name,
    firstEventAt: new Date(row.first_event_at).toISOString(),
    city: row.city,
    scope: row.scope === "france" ? "france" : "international",
    venue: competitionVenue(row.venue ?? undefined) ?? "outdoor",
    level: row.level,
  }));
}

const league = (row: LeagueRow, memberCount: number) => ({
  id: row.id,
  name: row.name,
  isPublic: row.is_public,
  inviteCode: row.invite_code,
  ownerId: row.owner_id,
  memberCount,
  target: row.player_target,
});

/** What a join function answered: the league, or why the player stays out. */
function outcome(result: { data: unknown; error: { code: string } | null }): JoinOutcome {
  const { data, error } = result;
  if (!error) return typeof data === "string" ? { outcome: "joined", leagueId: data } : { outcome: "unknown" };
  throwIfSuspended(error);
  if (error.code === "P0002" || error.code === "22P02") return { outcome: "unknown" };
  if (error.code === "54000") return { outcome: "full" };
  if (error.code === "FT012") return { outcome: "too_many" };
  if (error.code === "FT015") return { outcome: "mercato_open" };
  throw new UseCaseError("LEAGUES_UNAVAILABLE");
}

/** The player's session: row level security shows them the leagues they are in only. */
export function createSupabaseManagerLeagueRepository(client: SupabaseClient): ManagerLeagueRepository {
  return {
    async availableCompetitions() {
      return competitions(await client.rpc("list_manager_available_competitions"));
    },

    async create(name, isPublic, competitionIds, players, jokers = null) {
      const { data, error } = await client.rpc("create_manager_league", {
        p_name: name,
        p_public: isPublic,
        p_competitions: competitionIds,
        p_players: players,
        p_jokers: jokers,
      });
      throwIfSuspended(error);
      if (error?.code === "FT010") return "banned";
      if (error?.code === "FT087") return "jokers_refused";
      if (error?.code === "FT025") return "players_refused";
      if (error?.code === "FT027" || error?.code === "22P02") return "competitions_refused";
      if (error?.code === "23514" || error?.code === "FT076") throw new UseCaseError("LEAGUE_NAME_INVALID");
      if (error || typeof data !== "string") throw new UseCaseError("LEAGUES_UNAVAILABLE");
      return { id: data };
    },

    async join(code) {
      return outcome(await client.rpc("join_manager_league", { p_code: code }));
    },

    async joinPublic(id) {
      return outcome(await client.rpc("join_public_manager_league", { p_league: id }));
    },

    async inviteStatus(code) {
      const { data, error } = await client.rpc("manager_invite_status", { p_code: code });
      if (error?.code === "FT012") return { status: "unknown", season: null };
      if (error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
      const row = (
        data as {
          status: string;
          player_target: number;
          competition_count: number;
          jokers: string[] | null;
        }[]
      )[0];
      const status = row?.status;
      if (status !== "open" && status !== "full" && status !== "mercato_open") {
        return { status: "unknown", season: null };
      }
      return {
        status,
        season: plannedSeason(row!),
        jokers: (row!.jokers ?? []).filter(isManagerJoker),
      };
    },

    async listPublic() {
      const { data, error } = await client.rpc("list_public_manager_leagues");
      if (error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
      return (
        data as {
          league_id: string;
          name: string;
          member_count: number;
          player_target: number;
          competition_count: number;
        }[]
      ).map((row) => ({
        id: row.league_id,
        name: row.name,
        memberCount: Number(row.member_count),
        target: row.player_target,
        season: plannedSeason(row),
      }));
    },

    async listMine() {
      const { data, error } = await client
        .from("manager_leagues")
        .select("id, name, is_public, invite_code, owner_id, player_target, manager_members(count)")
        .returns<(LeagueRow & { manager_members: { count: number }[] })[]>();
      if (error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
      return data.map((row) => league(row, row.manager_members[0]?.count ?? 0));
    },

    async find(id) {
      const { data, error } = await client
        .from("manager_leagues")
        .select(
          "id, name, is_public, invite_code, owner_id, rules, player_target, mercato_starts_at, mercato_opened_at, mercato_closed_at, round_mode, season_legs, empty_teams, manager_rounds(round, ends_at), manager_members(user_id, joined_at, profiles!inner(pseudo, outfit))",
        )
        .eq("id", id)
        .returns<
          (LeagueRow &
            MercatoRow & {
            rules: ManagerRules;
            manager_rounds: { round: number; ends_at: string }[];
            manager_members: {
              user_id: string;
              joined_at: string;
              profiles: { pseudo: string; outfit: unknown };
            }[];
          })[]
        >();
      // A malformed id is a league that does not exist (22P02), not a broken database.
      if (error?.code === "22P02") return null;
      if (error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
      const row = data[0];
      if (!row) return null;
      const members = [...row.manager_members].sort((a, b) => a.joined_at.localeCompare(b.joined_at));
      const chosen = competitions(
        await client.rpc("list_manager_league_competitions", { p_league: id }),
      );
      return {
        ...league(row, members.length),
        rules: row.rules,
        competitions: chosen,
        mercato: {
          target: row.player_target,
          startsAt: iso(row.mercato_starts_at),
          openedAt: iso(row.mercato_opened_at),
          closedAt: iso(row.mercato_closed_at),
          roundMode: row.round_mode,
          legs: row.season_legs,
          emptyTeams: row.empty_teams,
          // Their real closes, in order: a round closes early once everyone finished it (#1084).
          closedRounds: [...row.manager_rounds]
            .sort((a, b) => a.round - b.round)
            .map((r) => new Date(r.ends_at).toISOString()),
        },
        participants: members.map((m) => ({
          userId: m.user_id,
          pseudo: m.profiles.pseudo,
          outfit: outfitOf(m.profiles.outfit),
        })),
      };
    },

    async setCompetitions(id, competitionIds, players) {
      const { error } = await client.rpc("set_manager_competitions", {
        p_league: id,
        p_competitions: competitionIds,
        p_players: players,
      });
      if (!error) return "set";
      if (error.code === "42501") return "not_owner";
      if (error.code === "FT025") return "players_refused";
      if (error.code === "FT015") return "mercato_open";
      if (error.code === "FT027" || error.code === "22P02") return "competitions_refused";
      throw new UseCaseError("LEAGUES_UNAVAILABLE");
    },

    async setMercato(id, settings) {
      const { rounds } = settings;
      const { error } = await client.rpc("set_manager_mercato", {
        p_league: id,
        p_starts_at: settings.startsAt,
        p_mode: rounds.mode,
        p_first_hours: rounds.mode === "custom" ? rounds.firstHours : null,
        p_next_hours: rounds.mode === "custom" ? rounds.nextHours : null,
      });
      if (!error) return "set";
      if (error.code === "42501") return "not_owner";
      if (error.code === "FT015") return "mercato_open";
      if (error.code === "22023") throw new UseCaseError("MERCATO_ROUNDS_INVALID");
      throw new UseCaseError("LEAGUES_UNAVAILABLE");
    },

    async launchMercato(id) {
      const { error } = await client.rpc("launch_manager_mercato", { p_league: id });
      if (!error) return "launched";
      if (error.code === "42501") return "not_owner";
      if (error.code === "FT015") return "mercato_open";
      if (error.code === "FT026") return "players_missing";
      if (error.code === "FT028") return "competitions_missing";
      throw new UseCaseError("LEAGUES_UNAVAILABLE");
    },

    async leave(id) {
      const { error } = await client.rpc("leave_manager_league", { p_league: id });
      if (!error || error.code === "22P02") return "left";
      if (error.code === "2BP01") return "owner";
      if (error.code === "FT015") return "mercato_open";
      throw new UseCaseError("LEAGUES_UNAVAILABLE");
    },

    async remove(id) {
      const { error } = await client.rpc("delete_manager_league", { p_league: id });
      if (!error || error.code === "22P02") return "deleted";
      if (error.code === "42501") return "not_owner";
      if (error.code === "FT015") return "mercato_open";
      throw new UseCaseError("LEAGUES_UNAVAILABLE");
    },

    async setJokers(id, jokers) {
      const { error } = await client.rpc("set_manager_league_jokers", {
        p_league: id,
        p_jokers: jokers,
      });
      if (!error) return "set";
      if (error.code === "42501" || error.code === "22P02") return "not_owner";
      if (error.code === "FT088") return "frozen";
      if (error.code === "FT087") return "jokers_refused";
      throw new UseCaseError("LEAGUES_UNAVAILABLE");
    },

    async newJokers(id) {
      const { data, error } = await client.rpc("manager_league_new_jokers", { p_league: id });
      if (error?.code === "42501" || error?.code === "22P02") return [];
      if (error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
      return ((data as string[] | null) ?? []).filter(isManagerJoker);
    },
  };
}
