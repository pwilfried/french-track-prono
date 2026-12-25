import { checkAnnouncement, type AnnouncementInput } from "@/domain/community";
import { isJokerValue, valuedJokerOf } from "@/domain/joker-values";
import type { ScaleValue } from "@/domain/scale";

import { MAX_CORRECTION_REASON } from "./edit-competition";
import { UseCaseError } from "./errors";
import type { EventReader } from "./list-events";
import { recomputeCompetition } from "./recompute-competition";

/** One value of the scale, as stored in `scoring_rules` (key in snake case). */
export type ScoringRule = ScaleValue;

/** « Corriger une erreur » (#1309): the values put right in a competition under way. */
export type ScaleCorrection = {
  competitionSlug: string;
  rules: ScoringRule[];
  /** Kept in the admin history. */
  reason: string;
  /** Published with the correction. */
  announcement: Pick<AnnouncementInput, "title" | "subtitle">;
  /** « Prévenir les joueurs »: one push notification for the announcement. */
  notify: boolean;
};

/** Port: the scale. Real adapter = Supabase (writes need an admin session), fake = in memory. */
export interface ScoringRuleRepository {
  /** The current scale: the one of the competitions still to lock. */
  list(): Promise<ScoringRule[]>;
  /** The scale a competition is scored with (src/domain/scale.ts); empty for an unknown one. */
  ofCompetition(competitionSlug: string): Promise<ScoringRule[]>;
  /** Changes the current scale: a competition past its first lock keeps its own. */
  set(key: string, value: number): Promise<"saved" | "not_admin" | "unknown">;
  /**
   * Changes the current scale and the one of a competition under way, with the line of the history
   * and the announcement: everything or nothing.
   */
  correct(
    correction: ScaleCorrection,
  ): Promise<"saved" | "not_admin" | "unknown" | "competition_not_found" | "not_underway">;
}

/** The order the back-office shows the scale in: the podium, the flair, then v0.9. */
export const RULE_ORDER = [
  "exact_slot",
  "wrong_place",
  "perfect_podium",
  "flair_bonus",
  "flair_threshold",
  "flair_min_players",
  "odds_exact",
  "odds_one_off",
  "odds_two_off",
  "mark_exact",
  "mark_near",
] as const;

const position = (key: string) => {
  const index = RULE_ORDER.indexOf(key as (typeof RULE_ORDER)[number]);
  return index === -1 ? RULE_ORDER.length : index;
};

export function listScoringRules(ports: { rules: ScoringRuleRepository }) {
  return {
    async execute(): Promise<ScoringRule[]> {
      const rules = await ports.rules.list();
      return [...rules].sort((a, b) => position(a.key) - position(b.key));
    },
  };
}

/** The scale a competition is scored with, in no order; empty for an unknown one. */
export function competitionScoringRules(ports: {
  rules: Pick<ScoringRuleRepository, "ofCompetition">;
}) {
  return {
    execute: (input: { competitionSlug: string }): Promise<ScoringRule[]> =>
      ports.rules.ofCompetition(input.competitionSlug),
  };
}

/** Not negative (0 switches a bonus off, #1310); the flair threshold is a share, at most 1. */
export const isRuleValue = ({ key, value }: ScoringRule) =>
  Number.isFinite(value) && value >= 0 && (key !== "flair_threshold" || value <= 1);

/** A joker value also stays within its bounds, on one of its steps (#1311). */
function checkRuleValue(rule: ScoringRule): void {
  const joker = valuedJokerOf(rule.key);
  if (joker && !isJokerValue(joker, rule.value)) throw new UseCaseError("JOKER_VALUE_INVALID");
  if (!isRuleValue(rule)) throw new UseCaseError("SCORING_RULE_INVALID");
}

/** The admin changes one value, for the competitions whose first lock is still to come. */
export function setScoringRule(ports: { rules: ScoringRuleRepository }) {
  return {
    async execute(input: { key: string; value: number }): Promise<void> {
      const { key, value } = input;
      checkRuleValue(input);
      const outcome = await ports.rules.set(key, value);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("SCORING_RULE_UNKNOWN");
    },
  };
}

/**
 * The first competition a change saved now counts for (#1311): the nearest one whose first lock is
 * still to come, or without an event yet. `competitions`: the ones not over, in running order.
 */
export function nextScaleCompetition(ports: { events: EventReader }) {
  return {
    async execute<T extends { slug: string }>(input: {
      competitions: readonly T[];
      now: Date;
    }): Promise<T | null> {
      for (const competition of input.competitions) {
        const events = await ports.events.listByCompetition(competition.slug);
        if (events.every((e) => Date.parse(e.lockAt) > input.now.getTime())) return competition;
      }
      return null;
    },
  };
}

type RecomputePorts = Parameters<typeof recomputeCompetition>[0];

/**
 * « Corriger une erreur » (#1309): the exception to « a change waits for the next competition ».
 * The competition under way takes the values, with a reason and an announcement to the players,
 * then all its points are computed again (#1215). Should that fail, the correction is saved and
 * « Recalculer tous les points » finishes the job.
 */
export function correctScoringRules(ports: { rules: ScoringRuleRepository } & RecomputePorts) {
  return {
    async execute(input: ScaleCorrection): Promise<{ finals: number }> {
      const reason = input.reason.trim();
      if (input.rules.length === 0) throw new UseCaseError("SCORING_RULE_INVALID");
      input.rules.forEach(checkRuleValue);
      if (reason.length === 0 || reason.length > MAX_CORRECTION_REASON) {
        throw new UseCaseError("SCALE_REASON_INVALID");
      }
      const announcement = checkAnnouncement({
        kind: "scale",
        title: input.announcement.title,
        subtitle: input.announcement.subtitle ?? "",
        link: "",
      });
      if (announcement === "ANNOUNCEMENT_INVALID") throw new UseCaseError(announcement);
      const outcome = await ports.rules.correct({
        ...input,
        reason,
        announcement: { title: announcement.title, subtitle: announcement.subtitle },
      });
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("SCORING_RULE_UNKNOWN");
      if (outcome === "competition_not_found") throw new UseCaseError("COMPETITION_NOT_FOUND");
      if (outcome === "not_underway") throw new UseCaseError("COMPETITION_NOT_UNDERWAY");
      return recomputeCompetition(ports).execute({ competitionSlug: input.competitionSlug });
    },
  };
}
