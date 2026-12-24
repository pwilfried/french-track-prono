"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { dismissPodiumFlag, excludeFromRanking } from "@/application/ranking-exclusions";
import { undoAdminAction } from "@/application/undo-admin-action";
import {
  createSupabaseAdminLogRepository,
  createSupabaseRankingExclusionRepository,
} from "@/infra";

import { formText } from "../../form-data";
import { adminOnly } from "../guard";
import { redrawSeason } from "./redraw";

export type FlagState = { line?: string; error?: ErrorCode };

/** The trophies follow at once; a draw that fails is made again by the daily one (#1134). */
async function redraw(client: SupabaseClient, season: number) {
  try {
    await redrawSeason(client, season);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
  }
  revalidatePath("/admin", "layout");
  revalidatePath("/profil");
  revalidatePath("/ligues", "layout");
  revalidatePath("/classement");
}

/** « Rien à reprocher » (#1316): the podium is kept as it is; the line comes back to undo it. */
export async function dismissFlagAction(
  leagueId: string,
  season: number,
  userIds: string[],
): Promise<FlagState> {
  const { client } = await adminOnly();
  try {
    const line = await dismissPodiumFlag({
      exclusions: createSupabaseRankingExclusionRepository(client),
    }).execute({ leagueId, season, userIds });
    revalidatePath("/admin/trophees");
    return { line };
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
}

/** « Annuler » right after « Rien à reprocher »: the group is flagged again. */
export async function undoFlagAction(line: string): Promise<FlagState> {
  const { client } = await adminOnly();
  const outcome = await undoAdminAction({ log: createSupabaseAdminLogRepository(client) }).execute({
    id: line,
  });
  revalidatePath("/admin/trophees");
  return outcome === "undone" ? {} : { line, error: "RANKING_EXCLUSION_UNAVAILABLE" };
}

/** The page of the exclusion, with its choices. */
const pageOf = (data: FormData, extra: Record<string, string> = {}) => {
  const query = new URLSearchParams();
  for (const name of ["joueur", "ligue", "lies"]) {
    const value = formText(data, name);
    if (value) query.set(name, value);
  }
  for (const [name, value] of Object.entries(extra)) query.set(name, value);
  return `/admin/trophees/exclure?${query}`;
};

/**
 * Excludes the players from the ranking chosen (#1316), draws the season's trophies again, and
 * shows the result with « Annuler »: no confirmation before.
 */
export async function excludeAction(data: FormData): Promise<void> {
  const { client } = await adminOnly();
  const season = Number(formText(data, "saison"));
  const league = formText(data, "ligue");
  const userIds = formText(data, "comptes").split(",").filter(Boolean);
  let target: string;
  try {
    const line = await excludeFromRanking({
      exclusions: createSupabaseRankingExclusionRepository(client),
    }).execute({
      userIds,
      leagueId: league === "general" ? null : league,
      season,
      reason: formText(data, "motif"),
    });
    await redraw(client, season);
    target = pageOf(data, { fait: line, n: String(userIds.length), saison: String(season) });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    target = pageOf(data, { erreur: error.code });
  }
  redirect(target);
}

/** « Annuler » after the exclusion: the Historique undoes it, the trophies are drawn again. */
export async function undoExclusionAction(data: FormData): Promise<void> {
  const { client } = await adminOnly();
  const outcome = await undoAdminAction({ log: createSupabaseAdminLogRepository(client) }).execute({
    id: formText(data, "fait"),
  });
  if (outcome === "undone") {
    const season = Number(formText(data, "saison"));
    if (Number.isInteger(season)) await redraw(client, season);
  }
  redirect(pageOf(data, { annule: outcome === "undone" ? "1" : "0" }));
}
