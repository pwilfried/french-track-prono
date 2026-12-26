"use server";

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
import { redrawAtOnce } from "./redraw";

export type FlagState = { line?: string; error?: ErrorCode };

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
    // No refresh of the page: the card stays, with « Annuler » in place.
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
  return outcome === "undone" ? {} : { line, error: "RANKING_EXCLUSION_UNAVAILABLE" };
}

/** The page of the exclusion, with its choices. */
const pageOf = (data: FormData, extra: Record<string, string> = {}) => {
  const query = new URLSearchParams();
  for (const name of ["joueur", "ligue", "lies", "retour"]) {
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
    await redrawAtOnce(client, season);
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
    if (Number.isInteger(season)) await redrawAtOnce(client, season);
  }
  redirect(pageOf(data, { annule: outcome === "undone" ? "1" : "0" }));
}
