"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import {
  cancelJokerCut,
  cutJoker,
  finishJokerCut,
  restoreJoker,
  setJokerActive,
} from "@/application/league-jokers";
import type { LeagueJokerRepository } from "@/application/league-jokers";
import { saveScale } from "@/application/scoring-rules";
import { jokerRuleKey, type ValuedJoker } from "@/domain/joker-values";
import type { JokerGame } from "@/domain/league-jokers";
import { createSupabaseLeagueJokerRepository, createSupabaseScoringRuleRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";
import { jokerName } from "./cards";

/** One change of the jokers by the admin, or why it did not happen; then their pages are stale. */
async function change<T>(
  act: (ports: { jokers: LeagueJokerRepository }) => Promise<T>,
): Promise<{ error: ErrorCode } | { error?: undefined; value: T }> {
  const { client } = await adminOnly();
  let value: T;
  try {
    value = await act({ jokers: createSupabaseLeagueJokerRepository(client) });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  // The rules explain the jokers turned on only.
  publicDataChanged("joker");
  revalidatePath("/admin/jokers", "layout");
  return { value };
}

/**
 * Puts a joker among the cards to choose from, or takes it out (#1090, #1312). No league changes:
 * the creators of the leagues not started see the new card (#2043). Written in the History.
 */
export async function setJokerActiveAction(
  game: JokerGame,
  joker: string,
  active: boolean,
): Promise<{ error?: ErrorCode }> {
  const { error } = await change((ports) => setJokerActive(ports).execute({ game, joker, active }));
  return { error };
}

/** « Couper partout » (#2378): asks for the stop, in 10 seconds, with its announcement. */
export async function cutJokerAction(
  game: JokerGame,
  joker: string,
  reason: string,
): Promise<{ error?: ErrorCode }> {
  const { announcement } = messages.leagueJokers.adminCut;
  const { error } = await change((ports) =>
    cutJoker(ports).execute({
      game,
      joker,
      reason,
      announce: (why) => ({
        title: announcement.title(jokerName(game, joker)),
        subtitle: announcement.subtitle[why],
      }),
    }),
  );
  return { error };
}

export async function cancelJokerCutAction(id: string): Promise<{ error?: ErrorCode }> {
  const { error } = await change((ports) => cancelJokerCut(ports).execute({ id }));
  return { error };
}

/** The 10 seconds are over. The cron job does it within the minute when the page was closed. */
export async function finishJokerCutAction(
  id: string,
): Promise<{ error?: ErrorCode; done?: boolean }> {
  const result = await change((ports) => finishJokerCut(ports).execute({ id }));
  return result.error ? { error: result.error } : { done: result.value!.done };
}

/** « Le remettre dans toutes les ligues »: the ones that had it, and only them. */
export async function restoreJokerAction(
  game: JokerGame,
  joker: string,
): Promise<{ error?: ErrorCode }> {
  const { error } = await change((ports) => restoreJoker(ports).execute({ game, joker }));
  return { error };
}

/** Sets the value of a joker (#1311), for the competitions whose first lock is still to come. */
export async function setJokerValueAction(
  joker: ValuedJoker,
  value: number,
): Promise<{ error?: ErrorCode }> {
  const { client } = await adminOnly();
  try {
    await saveScale({ rules: createSupabaseScoringRuleRepository(client) }).execute({
      rules: [{ key: jokerRuleKey(joker), value }],
      announcement: null,
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  publicDataChanged("scale");
  revalidatePath("/admin/jokers", "layout");
  return {};
}
