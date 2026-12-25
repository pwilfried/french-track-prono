import type { ScoringRule, ScoringRuleRepository } from "@/application/scoring-rules";
import { scaleOfCompetition, type ScaleVersion } from "@/domain/scale";

/** A competition of the fake; `firstLockAt`: ISO 8601, null without an event. */
type FakeCompetition = { slug: string; firstLockAt: string | null; over?: boolean };

/** Test double of the ScoringRuleRepository port: one store, a session per player. */
export function createInMemoryScoringRuleStore(
  rules: ScoringRule[],
  competitions: FakeCompetition[] = [],
) {
  const stored = rules.map((r) => ({ ...r }));
  const versions: ScaleVersion[] = rules.map((r) => ({ ...r, savedAt: new Date(0).toISOString() }));
  const save = ({ key, value }: ScoringRule, corrects?: string) => {
    stored.find((r) => r.key === key)!.value = value;
    const version = { key, value, savedAt: new Date().toISOString() };
    versions.push(version, ...(corrects ? [{ ...version, corrects }] : []));
  };
  const known = (key: string) => stored.some((r) => r.key === key);
  return {
    session(options: { isAdmin: boolean }): ScoringRuleRepository {
      return {
        async list() {
          return stored.map((r) => ({ ...r }));
        },
        async ofCompetition(slug) {
          const competition = competitions.find((c) => c.slug === slug);
          return competition ? scaleOfCompetition(versions, competition) : [];
        },
        async save({ rules: changed }) {
          if (!options.isAdmin) return "not_admin";
          if (!changed.every((r) => known(r.key))) return "unknown";
          for (const rule of changed) save(rule);
          return { undoId: crypto.randomUUID() };
        },
        async correct({ competitionSlug, rules: corrected }) {
          if (!options.isAdmin) return "not_admin";
          const competition = competitions.find((c) => c.slug === competitionSlug);
          if (!competition) return "competition_not_found";
          const { firstLockAt, over } = competition;
          if (over || firstLockAt === null || Date.parse(firstLockAt) > Date.now()) {
            return "not_underway";
          }
          if (!corrected.every((r) => known(r.key))) return "unknown";
          for (const rule of corrected) save(rule, competitionSlug);
          return "saved";
        },
      };
    },
  };
}
