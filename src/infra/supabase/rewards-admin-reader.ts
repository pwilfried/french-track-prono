import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";

export type TrophyRollLine = {
  id: string;
  userId: string;
  pseudo: string;
  kind: "general" | "league" | "manager" | "chrono" | "record" | "witness";
  metal: "gold" | "silver" | "bronze" | null;
  leagueId: string | null;
  leagueName: string | null;
};
export type BadgeLevelShare = {
  code: string;
  label: string;
  active: number;
  bronze: number;
  silver: number;
  gold: number;
};
export type WitnessPick = "saved" | "pending" | "unchanged" | "not_team";

function fail(error: { code?: string }): never {
  throw new UseCaseError(error.code === "42501" ? "NOT_ADMIN" : "TROPHIES_UNAVAILABLE", {
    cause: error.code,
  });
}

/** The reads and the pick of the rewards pages (#1315); the client carries the admin's session. */
export function createSupabaseRewardsAdminReader(client: SupabaseClient) {
  return {
    /** The roll of a season, narrowed to one league when given (#1315). */
    async roll(season: number, leagueId: string | null = null): Promise<TrophyRollLine[]> {
      const { data, error } = await client.rpc("admin_trophy_roll", {
        p_season: season,
        p_league: leagueId,
      });
      if (error) fail(error);
      return (
        (data as
          | {
              id: string;
              user_id: string;
              pseudo: string;
              kind: TrophyRollLine["kind"];
              metal: TrophyRollLine["metal"];
              league_id: string | null;
              league_name: string | null;
            }[]
          | null) ?? []
      ).map((r) => ({
        id: r.id,
        userId: r.user_id,
        pseudo: r.pseudo,
        kind: r.kind,
        metal: r.metal,
        leagueId: r.league_id,
        leagueName: r.league_name,
      }));
    },
    /** The leagues that won trophies in a season, for the filter of the roll. */
    async leagues(season: number): Promise<{ id: string; name: string }[]> {
      const { data, error } = await client.rpc("admin_trophy_leagues", { p_season: season });
      if (error) fail(error);
      return ((data as { league_id: string; league_name: string | null }[] | null) ?? [])
        .map((r) => ({ id: r.league_id, name: r.league_name ?? "" }))
        .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    },
    async counts(season: number): Promise<Record<string, number>> {
      const { data, error } = await client.rpc("admin_trophy_counts", { p_season: season });
      if (error) fail(error);
      return Object.fromEntries(
        ((data as { kind: string; total: number }[] | null) ?? []).map((r) => [
          r.kind,
          Number(r.total),
        ]),
      );
    },
    async badgeLevels(): Promise<BadgeLevelShare[]> {
      const { data, error } = await client.rpc("admin_badge_levels");
      if (error) fail(error);
      return (
        (data as
          | {
              badge_code: string;
              label: string;
              active: number;
              bronze: number;
              silver: number;
              gold: number;
            }[]
          | null) ?? []
      ).map((r) => ({
        code: r.badge_code,
        label: r.label,
        active: Number(r.active),
        bronze: Number(r.bronze),
        silver: Number(r.silver),
        gold: Number(r.gold),
      }));
    },
    async witnessCandidates(): Promise<{ id: string; pseudo: string }[]> {
      const { data, error } = await client.rpc("admin_trophy_witness_candidates");
      if (error) fail(error);
      return (data as { id: string; pseudo: string }[] | null) ?? [];
    },
    /** The account waiting for the next season (#1315), null when none waits. */
    async witnessPending(): Promise<{ pseudo: string; fromSeason: number } | null> {
      const { data, error } = await client.rpc("admin_trophy_witness_pending");
      if (error) fail(error);
      const row = ((data as { pseudo: string; from_season: number }[] | null) ?? [])[0];
      return row ? { pseudo: row.pseudo, fromSeason: row.from_season } : null;
    },
    async pickWitness(userId: string, correct: boolean): Promise<WitnessPick> {
      const { data, error } = await client.rpc("admin_pick_trophy_witness", {
        p_user: userId,
        p_correct: correct,
      });
      if (error) fail(error);
      return data as WitnessPick;
    },
  };
}
