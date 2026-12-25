import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { ScoringRule, ScoringRuleRepository } from "@/application/scoring-rules";

/** A rule as the database gives it: numeric may come as text. */
export type RuleRow = { key: string; value: number | string };
const toRule = (row: RuleRow) => ({ key: row.key, value: Number(row.value) });
const valuesOf = (rules: ScoringRule[]) =>
  Object.fromEntries(rules.map((r) => [r.key, r.value]));

/** A scale by its keys in snake case. */
export const scaleOf = (rows: readonly RuleRow[]): Record<string, number> =>
  Object.fromEntries(rows.map((row) => [row.key, Number(row.value)]));

/** Reads are public; writes go through admin_set_scale and admin_correct_scale (admins only). */
export function createSupabaseScoringRuleRepository(client: SupabaseClient): ScoringRuleRepository {
  return {
    async list() {
      const { data, error } = await client
        .from("scoring_rules")
        .select("key, value")
        .returns<RuleRow[]>();
      if (error) throw new UseCaseError("SCORING_RULES_UNAVAILABLE");
      return data.map(toRule);
    },

    async ofCompetition(competitionSlug) {
      const { data, error } = await client.rpc("competition_scale", {
        p_competition: competitionSlug,
      });
      if (error) throw new UseCaseError("SCORING_RULES_UNAVAILABLE");
      return (data as RuleRow[]).map(toRule);
    },

    async save({ rules, announcement }) {
      const { data, error } = await client.rpc("admin_set_scale", {
        p_rules: valuesOf(rules),
        p_title: announcement?.title ?? null,
        p_subtitle: announcement?.subtitle ?? null,
      });
      if (!error) return { undoId: data as string };
      if (error.code === "42501") return "not_admin";
      if (error.code === "FT007") return "unknown";
      if (error.code === "22023") throw new UseCaseError("SCORING_RULE_INVALID");
      throw new UseCaseError("SCORING_RULES_UNAVAILABLE");
    },

    async correct({ competitionSlug, rules, reason, announcement, notify }) {
      const { error } = await client.rpc("admin_correct_scale", {
        p_competition: competitionSlug,
        p_rules: valuesOf(rules),
        p_reason: reason,
        p_title: announcement.title,
        p_subtitle: announcement.subtitle,
        p_notify: notify,
      });
      if (!error) return "saved";
      if (error.code === "42501") return "not_admin";
      if (error.code === "FT007") return "unknown";
      if (error.code === "P0002") return "competition_not_found";
      if (error.code === "FT126") return "not_underway";
      if (error.code === "22023") throw new UseCaseError("SCORING_RULE_INVALID");
      throw new UseCaseError("SCORING_RULES_UNAVAILABLE");
    },
  };
}
