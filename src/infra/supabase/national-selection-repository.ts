import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { NationalSelectionRepository } from "@/application/national-selection";

import { athleteOf, type AthleteRow } from "./national-team-repository";

type SheetRow = {
  lock_at: string;
  selection_points: number;
  rare_bonus: number;
  rare_below_percent: number;
  rare_min_players: number;
  players: number;
  counts: { id: string; name: string; picks: number }[] | null;
  french: (AthleteRow & { variants: string[] })[];
  selection: {
    announced_on: string;
    next_on: string | null;
    published_at: string;
    athletes: { id: string; name: string }[];
  } | null;
};

/** The codes of the functions (supabase/migrations/…_national_selection.sql). */
const CODES: Record<string, ErrorCode> = {
  "42501": "NOT_ADMIN",
  FT004: "COMPETITION_NOT_FOUND",
  FT114: "NATIONAL_TEAM_NOT_FOUND",
  FT123: "NATIONAL_SELECTION_TOO_EARLY",
  FT124: "NATIONAL_SELECTION_DATES_INVALID",
  FT125: "NATIONAL_SELECTION_TO_CHECK",
};

/** The codes of admin_create_athletes. */
const CREATE_CODES: Record<string, ErrorCode> = {
  "42501": "NOT_ADMIN",
  "22023": "NATIONAL_SELECTION_ATHLETE_INVALID",
  "23505": "NATIONAL_SELECTION_ATHLETE_EXISTS",
};

const refuse = (error: { code?: string }, codes = CODES): never => {
  throw new UseCaseError(codes[error.code ?? ""] ?? "NATIONAL_SELECTION_UNAVAILABLE", {
    cause: error.code,
  });
};

/** The real selection of « Ma sélection » (#2343), through the admin functions. */
export function createSupabaseNationalSelectionRepository(
  client: SupabaseClient,
): NationalSelectionRepository {
  return {
    async find(competitionSlug) {
      const { data, error } = await client.rpc("admin_national_selection", {
        p_slug: competitionSlug,
      });
      if (error) return refuse(error);
      const row = data as SheetRow | null;
      return (
        row && {
          lockAt: new Date(row.lock_at).toISOString(),
          rules: {
            selectionPoints: row.selection_points,
            rareBonus: row.rare_bonus,
            rareBelowPercent: row.rare_below_percent,
            rareMinPlayers: row.rare_min_players,
          },
          players: row.players,
          counts:
            row.counts && row.counts.map(({ id, name, picks }) => ({ athleteId: id, name, picks })),
          french: row.french.map((a) => ({ ...athleteOf(a), variants: a.variants })),
          published: row.selection && {
            announcedOn: row.selection.announced_on,
            nextOn: row.selection.next_on,
            publishedAt: new Date(row.selection.published_at).toISOString(),
            athletes: row.selection.athletes.map(({ id, name }) => ({ athleteId: id, name })),
          },
        }
      );
    },
    async publish(competitionSlug, { announcedOn, nextOn, selected, greatAbsent }) {
      const { error } = await client.rpc("admin_publish_national_selection", {
        p_slug: competitionSlug,
        p_announced_on: announcedOn,
        p_next_on: nextOn,
        p_athletes: selected.map(({ athleteId, points, rare }) => ({
          id: athleteId,
          points,
          rare,
        })),
        p_absent: greatAbsent?.athleteId ?? null,
        p_absent_percent: greatAbsent?.percent ?? null,
      });
      if (error) refuse(error);
    },
    async keepNames(names) {
      // 100 at most per call.
      for (let from = 0; from < names.length; from += 100) {
        const { error } = await client.rpc("admin_add_athlete_name_variants", {
          p_variants: names
            .slice(from, from + 100)
            .map(({ athleteId, name }) => ({ athlete: athleteId, name })),
        });
        if (error) refuse(error);
      }
    },
    async createAthletes(athletes) {
      const { error } = await client.rpc("admin_create_athletes", {
        p_athletes: athletes.map((a, index) => ({ index, country: "FRA", ...a })),
        p_source: "national_selection",
      });
      if (error) refuse(error, CREATE_CODES);
    },
  };
}
