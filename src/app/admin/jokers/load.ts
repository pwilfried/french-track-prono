import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import { getJokerBoard } from "@/application/league-jokers";
import { listScoringRules } from "@/application/scoring-rules";
import { jokerValuesOf } from "@/domain/joker-values";
import type { JokerGame } from "@/domain/league-jokers";
import { createSupabaseLeagueJokerRepository, createSupabaseScoringRuleRepository } from "@/infra";

import { jokerViews } from "./cards";

/** The jokers of a game with their figures and the current scale; null when they cannot be read. */
export async function loadJokers(client: SupabaseClient, game: JokerGame) {
  try {
    const [board, rules] = await Promise.all([
      getJokerBoard({ jokers: createSupabaseLeagueJokerRepository(client) }).execute({ game }),
      listScoringRules({ rules: createSupabaseScoringRuleRepository(client) }).execute(),
    ]);
    const scale = Object.fromEntries(rules.map((r) => [r.key, r.value]));
    return { ...jokerViews(game, board, jokerValuesOf(scale)), watch: board.watch, scale };
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}
