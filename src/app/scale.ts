import { cache } from "react";

import { UseCaseError } from "@/application/errors";
import { playerScale, type PlayerScale } from "@/application/scale-calendar";
import {
  competitionScoringRules,
  listScoringRules,
  type ScoringRule,
} from "@/application/scoring-rules";
import type { JokerGame } from "@/domain/league-jokers";
import { DEFAULT_RULES } from "@/domain/scoring";

import { publicCompetitions, publicEventReader, publicScale } from "./public-data";

/** The scale by rule key, when the stored one cannot be read. */
const DEFAULTS: Record<string, number> = {
  exact_slot: DEFAULT_RULES.exactSlot,
  wrong_place: DEFAULT_RULES.wrongPlace,
  perfect_podium: DEFAULT_RULES.perfectPodium,
  flair_bonus: DEFAULT_RULES.flairBonus,
  flair_threshold: DEFAULT_RULES.flairThreshold,
  flair_min_players: DEFAULT_RULES.flairMinPlayers,
  odds_exact: DEFAULT_RULES.oddsExact,
  odds_one_off: DEFAULT_RULES.oddsOneOff,
  odds_two_off: DEFAULT_RULES.oddsTwoOff,
  mark_exact: DEFAULT_RULES.markExact,
  mark_near: DEFAULT_RULES.markNear,
};

const byKey = (rules: ScoringRule[]) => ({
  ...DEFAULTS,
  ...Object.fromEntries(rules.map((r) => [r.key, r.value])),
});

/**
 * The scale as stored (the admin can change it; kept across requests, see public-data.ts); the
 * defaults when it cannot be read. With a competition: the scale its points are computed with
 * (#1309), for the pages of its events; without: the current one.
 */
export const loadScale = cache(
  async (competitionSlug?: string): Promise<Record<string, number>> => {
    try {
      const ports = { rules: publicScale() };
      const rules = competitionSlug
        ? await competitionScoringRules(ports).execute({ competitionSlug })
        : await listScoringRules(ports).execute();
      return byKey(rules);
    } catch (error) {
      if (error instanceof UseCaseError) return DEFAULTS;
      throw error;
    }
  },
);

/** The scale « Comment jouer » tells for a game: the one in force, and a change planned (#1310). */
export async function loadPlayerScale(game: JokerGame): Promise<{
  scale: Record<string, number>;
  planned: PlayerScale["planned"];
}> {
  try {
    const { rules, planned } = await playerScale({
      rules: publicScale(),
      competitions: publicCompetitions(),
      events: publicEventReader(),
    }).execute({ now: new Date(), game });
    return { scale: byKey(rules), planned };
  } catch (error) {
    if (error instanceof UseCaseError) return { scale: await loadScale(), planned: null };
    throw error;
  }
}
