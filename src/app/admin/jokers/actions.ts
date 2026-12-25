"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { setJokerActive } from "@/application/league-jokers";
import { saveScale } from "@/application/scoring-rules";
import { jokerRuleKey, type ValuedJoker } from "@/domain/joker-values";
import type { JokerGame } from "@/domain/league-jokers";
import { createSupabaseLeagueJokerRepository, createSupabaseScoringRuleRepository } from "@/infra";

import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";

/**
 * Puts a joker among the cards to choose from, or takes it out (#1090, #1312). No league changes:
 * the creators of the leagues not started see the new card (#2043). Written in the History.
 */
export async function setJokerActiveAction(
  game: JokerGame,
  joker: string,
  active: boolean,
): Promise<{ error?: ErrorCode }> {
  const { client } = await adminOnly();
  try {
    await setJokerActive({ jokers: createSupabaseLeagueJokerRepository(client) }).execute({
      game,
      joker,
      active,
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath("/admin/jokers", "layout");
  return {};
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
