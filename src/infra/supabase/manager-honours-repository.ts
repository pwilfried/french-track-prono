import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { ManagerHonoursRepository } from "@/application/manager-honours";
import type { ManagerHonours } from "@/domain/manager-honours";

type StandingJson = {
  user_id: string;
  rank: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  scored: number;
  conceded: number;
  difference: number;
  points: number;
};
type DuelJson = {
  round: number;
  home_id: string;
  away_id: string;
  home_score: number;
  away_score: number;
};
type PlayerJson = {
  user_id: string;
  manager_points: number;
  best_athlete: { athlete_id?: string; name: string; points: number } | null;
};
export type HonoursRow = {
  league_id: string;
  champion_id: string | null;
  ended_at: string;
  standings: StandingJson[];
  duels: DuelJson[];
  players: PlayerJson[];
  champion_changed_at: string | null;
  former_champion_id: string | null;
  league: { name: string } | null;
};

export const HONOURS_COLUMNS =
  "league_id, champion_id, ended_at, standings, duels, players, champion_changed_at, former_champion_id, league:manager_leagues(name)";

/** Without `countries`, the best athletes come without theirs. */
export const toHonours = (row: HonoursRow, countries = new Map<string, string>()): ManagerHonours => ({
  leagueId: row.league_id,
  leagueName: row.league?.name ?? "",
  endedAt: new Date(row.ended_at).toISOString(),
  championId: row.champion_id,
  standings: row.standings.map((s) => ({
    userId: s.user_id,
    rank: s.rank,
    played: s.played,
    wins: s.wins,
    draws: s.draws,
    losses: s.losses,
    scored: s.scored,
    conceded: s.conceded,
    difference: s.difference,
    points: s.points,
  })),
  duels: row.duels.map((d) => ({
    round: d.round,
    home: d.home_id,
    away: d.away_id,
    homeScore: d.home_score,
    awayScore: d.away_score,
  })),
  players: row.players.map((p) => ({
    userId: p.user_id,
    managerPoints: p.manager_points,
    bestAthlete: p.best_athlete && {
      name: p.best_athlete.name,
      points: p.best_athlete.points,
      ...(p.best_athlete.athlete_id && countries.has(p.best_athlete.athlete_id)
        ? { country: countries.get(p.best_athlete.athlete_id)! }
        : {}),
    },
  })),
  titleChange: row.champion_changed_at ? { formerId: row.former_champion_id } : null,
});

/** The participants read the frozen honours of their leagues (#434), row level security. */
export function createSupabaseManagerHonoursRepository(
  client: SupabaseClient,
): ManagerHonoursRepository {
  /** The country of each best athlete, for the singlet (one read of the public athletes). */
  async function countriesOf(rows: HonoursRow[]) {
    const ids = [
      ...new Set(
        rows.flatMap((r) => r.players.map((p) => p.best_athlete?.athlete_id).filter(Boolean)),
      ),
    ] as string[];
    const countries = new Map<string, string>();
    if (ids.length === 0) return countries;
    const { data } = await client.from("athletes").select("id, country_code").in("id", ids);
    for (const a of (data ?? []) as { id: string; country_code: string | null }[]) {
      if (a.country_code) countries.set(a.id, a.country_code);
    }
    return countries;
  }
  return {
    async find(leagueId) {
      const { data, error } = await client
        .from("manager_honours")
        .select(HONOURS_COLUMNS)
        .eq("league_id", leagueId)
        .maybeSingle();
      if (error) throw new UseCaseError("MANAGER_HONOURS_UNAVAILABLE");
      if (!data) return null;
      const row = data as unknown as HonoursRow;
      return toHonours(row, await countriesOf([row]));
    },
    async mine() {
      // A player finishes a few seasons a year: one page is enough.
      const { data, error } = await client
        .from("manager_honours")
        .select(HONOURS_COLUMNS)
        .order("ended_at", { ascending: false })
        .order("league_id");
      if (error) throw new UseCaseError("MANAGER_HONOURS_UNAVAILABLE");
      const rows = (data ?? []) as unknown as HonoursRow[];
      const countries = await countriesOf(rows);
      return rows.map((r) => toHonours(r, countries));
    },
  };
}
