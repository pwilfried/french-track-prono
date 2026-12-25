import { isValuedManagerJoker, valuedJokerOf } from "@/domain/joker-values";
import type { JokerGame } from "@/domain/league-jokers";
import { scaleChanges, type ScaleChange } from "@/domain/scale";

import type { CompetitionAdminRepository, CompetitionSummary } from "./create-competition";
import type { EventReader } from "./list-events";
import type { ScoringRule, ScoringRuleRepository } from "./scoring-rules";

type Calendar = {
  competitions: Pick<CompetitionAdminRepository, "list">;
  events: Pick<EventReader, "listByCompetition">;
};

/** A competition a change of the scale is about. */
export type ScaleTarget = { slug: string; name: string; startsOn: string };

const target = ({ slug, name, startsOn }: CompetitionSummary): ScaleTarget => ({
  slug,
  name,
  startsOn,
});

/** Competition dates are days (YYYY-MM-DD). */
const dayOf = (now: Date) => now.toISOString().slice(0, 10);

/** The competitions players see, by start day. */
const published = async (ports: Calendar) =>
  (await ports.competitions.list())
    .filter((c) => !c.draft)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.slug.localeCompare(b.slug));

/**
 * Past its first lock, a competition keeps its scale to the end (#1309), even when its events are
 * all put off after it (#2548).
 */
const hasLocked = async (
  ports: Calendar,
  { slug, firstLockAt }: Pick<CompetitionSummary, "slug" | "firstLockAt">,
  now: Date,
) =>
  firstLockAt !== null ||
  (await ports.events.listByCompetition(slug)).some((e) => Date.parse(e.lockAt) <= now.getTime());

/**
 * « À partir de quand » (#1310): the next competition, the first a change of the scale counts for,
 * and those under way (past their first lock, not over), which only a correction changes.
 */
export function scaleTargets(ports: Calendar) {
  return {
    async execute(input: {
      now: Date;
    }): Promise<{ next: ScaleTarget | null; underway: ScaleTarget[] }> {
      const today = dayOf(input.now);
      const underway: ScaleTarget[] = [];
      let next: ScaleTarget | null = null;
      for (const competition of (await published(ports)).filter((c) => c.endsOn >= today)) {
        // The later ones have not locked either: no need to read their events.
        if (next && competition.startsOn > today) break;
        if (await hasLocked(ports, competition, input.now)) underway.push(target(competition));
        else next ??= target(competition);
      }
      return { next, underway };
    },
  };
}

export type PlayerScale = {
  /** The scale in force: the one of the last competition past its first lock. */
  rules: ScoringRule[];
  /** A change already saved; `from`: the competition it starts with, null when none is planned. */
  planned: { from: string | null; changes: ScaleChange[] } | null;
};

/**
 * The scale as « Comment jouer » tells it (#1310): in force, and the change to come. Each game has
 * its page: only the changes of `game` are told (#2377).
 */
export function playerScale(
  ports: Calendar & { rules: Pick<ScoringRuleRepository, "list" | "ofCompetition"> },
) {
  return {
    async execute(input: { now: Date; game: JokerGame }): Promise<PlayerScale> {
      const current = await ports.rules.list();
      const today = dayOf(input.now);
      const started = (await published(ports)).filter((c) => c.startsOn <= today).reverse();
      for (const competition of started) {
        if (!(await hasLocked(ports, competition, input.now))) continue;
        const rules = await ports.rules.ofCompetition(competition.slug);
        const changes = scaleChanges(rules, current).filter(
          (c) => isValuedManagerJoker(valuedJokerOf(c.key)) === (input.game === "manager"),
        );
        if (changes.length === 0) return { rules, planned: null };
        const { next } = await scaleTargets(ports).execute(input);
        return { rules, planned: { from: next?.name ?? null, changes } };
      }
      return { rules: current, planned: null };
    },
  };
}
