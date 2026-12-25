"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { setJokerActive } from "@/application/league-jokers";
import { saveScale } from "@/application/scoring-rules";
import { jokerRuleKey, type ValuedJoker } from "@/domain/joker-values";
import { createSupabaseLeagueJokerRepository, createSupabaseScoringRuleRepository } from "@/infra";

import { formText } from "../../form-data";
import { publicDataChanged } from "../../public-data";
import { adminOnly } from "../guard";

export type JokerState = { error?: ErrorCode; saved?: boolean };

/** Turns a joker of the catalogue on or off (#1090): the leagues created from now on follow it. */
export async function setJokerActiveAction(_: JokerState, data: FormData): Promise<JokerState> {
  const { client } = await adminOnly();
  const game = formText(data, "game") === "manager" ? "manager" : "predictions";
  try {
    await setJokerActive({ jokers: createSupabaseLeagueJokerRepository(client) }).execute({
      game,
      joker: formText(data, "joker"),
      active: formText(data, "active") === "1",
    });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath("/admin/jokers");
  return { saved: true };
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
  revalidatePath("/admin/jokers");
  return {};
}
