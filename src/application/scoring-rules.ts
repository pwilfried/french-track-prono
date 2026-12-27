import { checkAnnouncement, type AnnouncementInput } from "@/domain/community";
import { valuedJokerOf } from "@/domain/joker-values";
import { isScaleValue, isScoringRule, SCALE_KEYS, type ScaleValue } from "@/domain/scale";

import { MAX_CORRECTION_REASON } from "./edit-competition";
import { UseCaseError } from "./errors";
import { recomputeCompetition } from "./recompute-competition";

/** One value of the scale, as stored in `scoring_rules` (key in snake case). */
export type ScoringRule = ScaleValue;

/** What the players are told of a change of the scale. */
type ScaleAnnouncement = Pick<AnnouncementInput, "title" | "subtitle">;

/** The values changed for the competitions still to lock, saved together (#1310). */
export type ScaleSave = {
  rules: ScoringRule[];
  /** « Prévenir les joueurs »: published and notified with the change; null: nothing said. */
  announcement: ScaleAnnouncement | null;
};

/** « Corriger une erreur » (#1309): the values put right in a competition under way. */
export type ScaleCorrection = {
  competitionSlug: string;
  rules: ScoringRule[];
  /** Kept in the admin history. */
  reason: string;
  /** Published with the correction. */
  announcement: ScaleAnnouncement;
  /** « Prévenir les joueurs »: one push notification for the announcement. */
  notify: boolean;
};

/** Port: the scale. Real adapter = Supabase (writes need an admin session), fake = in memory. */
export interface ScoringRuleRepository {
  /** The current scale: the one of the competitions still to lock. */
  list(): Promise<ScoringRule[]>;
  /** The scale a competition is scored with (src/domain/scale.ts); empty for an unknown one. */
  ofCompetition(competitionSlug: string): Promise<ScoringRule[]>;
  /**
   * Changes the current scale: a competition past its first lock keeps its own. Everything or
   * nothing, in one line of the history, whose `undoId` undoes it all.
   */
  save(change: ScaleSave): Promise<{ undoId: string } | "not_admin" | "unknown">;
  /**
   * Changes the current scale and the one of a competition under way, with the line of the history
   * and the announcement: everything or nothing.
   */
  correct(
    correction: ScaleCorrection,
  ): Promise<"saved" | "not_admin" | "unknown" | "competition_not_found" | "not_underway">;
}

const position = (key: string) => {
  const index = SCALE_KEYS.indexOf(key);
  return index === -1 ? SCALE_KEYS.length : index;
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

/** Refuses values the scale cannot take, as codes: an unknown rule, or one out of its bounds. */
export function checkRules(rules: readonly ScoringRule[]): void {
  const isJoker = (r: ScoringRule) => valuedJokerOf(r.key) !== null;
  if (!rules.every((r) => isScoringRule(r.key) || isJoker(r))) {
    throw new UseCaseError("SCORING_RULE_UNKNOWN");
  }
  const invalid = rules.find((r) => !isScaleValue(r));
  if (invalid) {
    throw new UseCaseError(isJoker(invalid) ? "JOKER_VALUE_INVALID" : "SCORING_RULE_INVALID");
  }
}

function checkChange(rules: readonly ScoringRule[]) {
  if (rules.length === 0) throw new UseCaseError("SCORING_RULE_INVALID");
  checkRules(rules);
}

function readAnnouncement({ title, subtitle }: ScaleAnnouncement): ScaleAnnouncement {
  const checked = checkAnnouncement({ kind: "scale", title, subtitle: subtitle ?? "", link: "" });
  if (checked === "ANNOUNCEMENT_INVALID") throw new UseCaseError(checked);
  return { title: checked.title, subtitle: checked.subtitle };
}

/**
 * The admin saves the values they changed, all at once, for the competitions whose first lock is
 * still to come (#1310). `undoId` undoes the save, announcement included.
 */
export function saveScale(ports: { rules: Pick<ScoringRuleRepository, "save"> }) {
  return {
    async execute({ rules, announcement }: ScaleSave): Promise<{ undoId: string }> {
      checkChange(rules);
      const outcome = await ports.rules.save({
        rules,
        announcement: announcement && readAnnouncement(announcement),
      });
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("SCORING_RULE_UNKNOWN");
      return outcome;
    },
  };
}

type RecomputePorts = Parameters<typeof recomputeCompetition>[0];

/**
 * « Corriger une erreur » (#1309): the exception to « a change waits for the next competition ».
 * The competition under way takes the values, with a reason and an announcement to the players,
 * then all its points are computed again (#1215). Should that fail, the correction is saved
 * (`finals` is null) and « Recalculer tous les points » finishes the job.
 */
export function correctScoringRules(ports: { rules: ScoringRuleRepository } & RecomputePorts) {
  return {
    async execute(input: ScaleCorrection): Promise<{ finals: number | null }> {
      const reason = input.reason.trim();
      checkChange(input.rules);
      if (reason.length === 0 || reason.length > MAX_CORRECTION_REASON) {
        throw new UseCaseError("SCALE_REASON_INVALID");
      }
      const announcement = readAnnouncement(input.announcement);
      const outcome = await ports.rules.correct({ ...input, reason, announcement });
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "unknown") throw new UseCaseError("SCORING_RULE_UNKNOWN");
      if (outcome === "competition_not_found") throw new UseCaseError("COMPETITION_NOT_FOUND");
      if (outcome === "not_underway") throw new UseCaseError("COMPETITION_NOT_UNDERWAY");
      try {
        return await recomputeCompetition(ports).execute({
          competitionSlug: input.competitionSlug,
        });
      } catch (error) {
        if (error instanceof UseCaseError) return { finals: null };
        throw error;
      }
    },
  };
}
