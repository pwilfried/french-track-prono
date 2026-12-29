import { competitionDay } from "./competition";
import { eveningDates } from "./evening-date";
import { eventPhase } from "./countdown";

/** What « Mes pronos » needs of a final to sort it into an evening (#1445). */
type Final = { competitionSlug: string; startsAt: string; lockAt: string };

const DAY_MS = 86_400_000;

const byStart = <T extends Final>(a: T, b: T) => a.startsAt.localeCompare(b.startsAt);

/** The red dot on « Mes pronos » (#1445): the open finals that lock within the next 24 hours. */
export function closingWithinADay(finals: Final[], now: Date): number {
  return finals.filter(
    (f) => eventPhase(now, f.lockAt) === "open" && Date.parse(f.lockAt) - now.getTime() <= DAY_MS,
  ).length;
}

/**
 * The next evening of « À jouer » (#1445): the competition of the open final that locks first, and
 * its open finals of that competition day (the night until 6 am in the evening before), the first
 * to start first. Null without an open final.
 */
export function nextEvening<T extends Final>(
  finals: T[],
  now: Date,
): { competitionSlug: string; finals: T[] } | null {
  const open = finals.filter((f) => eventPhase(now, f.lockAt) === "open");
  const first = [...open].sort((a, b) => a.lockAt.localeCompare(b.lockAt))[0];
  if (!first) return null;
  const day = competitionDay(first.startsAt);
  return {
    competitionSlug: first.competitionSlug,
    finals: open
      .filter(
        (f) => f.competitionSlug === first.competitionSlug && competitionDay(f.startsAt) === day,
      )
      .sort(byStart),
  };
}

/**
 * « Plus tard » (#1445): the finals by competition, the first to start first, each with its finals
 * in order and the true Paris dates they span (#3054).
 */
export function laterByCompetition<T extends Final>(
  finals: T[],
): { competitionSlug: string; firstDay: string; lastDay: string; finals: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const f of [...finals].sort(byStart)) {
    groups.set(f.competitionSlug, [...(groups.get(f.competitionSlug) ?? []), f]);
  }
  return [...groups].map(([competitionSlug, list]) => {
    const { first, last } = eveningDates(list);
    return { competitionSlug, firstDay: first, lastDay: last, finals: list };
  });
}

/** At most this many finals in a chain of « Faire mes n podiums » (bounds the URL). */
export const EVENING_CHAIN_MAX = 40;

const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;

/**
 * The finals of « Faire mes n podiums » (#1445), as the URL carries them (`?soiree=a,b,c`): the
 * valid event slugs only, once each, at most {@link EVENING_CHAIN_MAX}.
 */
export function readEveningChain(param: string | undefined): string[] {
  if (!param) return [];
  const slugs = param.split(",").filter((s) => SLUG.test(s));
  return [...new Set(slugs)].slice(0, EVENING_CHAIN_MAX);
}

/** The final to open after the current one in the chain; null after the last or outside it. */
export function nextInEvening(chain: string[], current: string): string | null {
  const at = chain.indexOf(current);
  return at === -1 ? null : (chain[at + 1] ?? null);
}
