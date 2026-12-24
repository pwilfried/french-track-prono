import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";

export type TrophyRollLine = {
  id: string;
  pseudo: string;
  kind: "general" | "league" | "manager" | "chrono" | "record" | "witness";
  metal: "gold" | "silver" | "bronze" | null;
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
export type WitnessPick = "saved" | "unchanged" | "not_team" | "season_running";

function fail(error: { code?: string }): never {
  throw new UseCaseError(error.code === "42501" ? "NOT_ADMIN" : "TROPHIES_UNAVAILABLE", {
    cause: error.code,
  });
}

/** The reads and the pick of the rewards pages (#1315); the client carries the admin's session. */
export function createSupabaseRewardsAdminReader(client: SupabaseClient) {
  return {
    async roll(season: number): Promise<TrophyRollLine[]> {
      const { data, error } = await client.rpc("admin_trophy_roll", { p_season: season });
      if (error) fail(error);
      return (
        (data as
          | {
              id: string;
              pseudo: string;
              kind: TrophyRollLine["kind"];
              metal: TrophyRollLine["metal"];
              league_name: string | null;
            }[]
          | null) ?? []
      ).map((r) => ({
        id: r.id,
        pseudo: r.pseudo,
        kind: r.kind,
        metal: r.metal,
        leagueName: r.league_name,
      }));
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
