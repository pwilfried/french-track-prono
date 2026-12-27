// The tabs of a league page and its « Pronos » tab (#1447).
import { competitionDay } from "./competition";
import { eventPhase } from "./countdown";
import type { Cancellation } from "./event-cancellation";

export const LEAGUE_TABS = ["classement", "pronos", "jokers"] as const;
export type LeagueTab = (typeof LEAGUE_TABS)[number];

/** A league opens on « Pronos » while a podium is left to do there, else on « Classement ». */
export function defaultLeagueTab(toPlay: number): LeagueTab {
  return toPlay > 0 ? "pronos" : "classement";
}

/** The tab asked in the URL (`?onglet=`), or the default one for anything else. */
export function leagueTabOf(asked: string | undefined, toPlay: number): LeagueTab {
  return LEAGUE_TABS.find((t) => t === asked) ?? defaultLeagueTab(toPlay);
}

/** A final of the league, as the « Pronos » tab needs it. */
export type PronoEvent = {
  id: string;
  competitionSlug: string;
  /** ISO 8601. */
  startsAt: string;
  /** ISO 8601: predictions close then. */
  lockAt: string;
  /** False for a final of a family the league does not count (#613). */
  counts: boolean;
  /** Set once the result is published. */
  winner?: string | null;
  /** Cancelled by the admin (#2302): over, without a winner. */
  cancellation?: Cancellation | null;
};

const byLock = (a: PronoEvent, b: PronoEvent) =>
  Date.parse(a.lockAt) - Date.parse(b.lockAt) || a.startsAt.localeCompare(b.startsAt);
const byStart = (a: PronoEvent, b: PronoEvent) => a.startsAt.localeCompare(b.startsAt);

const isOver = (e: PronoEvent) => !!e.winner || !!e.cancellation;
const isOpen = (e: PronoEvent, now: Date) => !isOver(e) && eventPhase(now, e.lockAt) === "open";

/**
 * The finals that count in the league, in the competitions chosen (null: all): open to predict
 * (closest to its lock first), under way (locked, no result yet), finished or cancelled (latest first).
 */
export function leaguePronos<E extends PronoEvent>(
  events: E[],
  input: { now: Date; competitions: readonly string[] | null },
): { open: E[]; live: E[]; finished: E[] } {
  const shown = events.filter(
    (e) => e.counts && (!input.competitions || input.competitions.includes(e.competitionSlug)),
  );
  return {
    open: shown.filter((e) => isOpen(e, input.now)).sort(byLock),
    live: shown.filter((e) => !isOver(e) && !isOpen(e, input.now)).sort(byStart),
    finished: shown.filter(isOver).sort((a, b) => byStart(b, a)),
  };
}

/**
 * « À jouer »: the open finals of the league with no podium of mine yet; none in a closed league,
 * which counts nothing any more. The badge of the « Pronos » tab and the events card share it.
 */
export function toPlayCount(
  events: PronoEvent[],
  predicted: Set<string>,
  now: Date,
  closed = false,
): number {
  if (closed) return 0;
  return events.filter((e) => e.counts && isOpen(e, now) && !predicted.has(e.id)).length;
}

/**
 * « À pronostiquer » with a realistic volume (≈ 150 open finals): the evening closest to its lock
 * first, `max` finals at most, then the others folded by competition. `open` comes sorted by lock.
 */
export function nearestEvening<E extends PronoEvent>(
  open: E[],
  max: number,
): { first: E[]; rest: { competitionSlug: string; events: E[] }[] } {
  const [lead] = open;
  if (!lead) return { first: [], rest: [] };
  const day = competitionDay(lead.startsAt);
  const first = open.filter((e) => competitionDay(e.startsAt) === day).slice(0, max);
  const rest: { competitionSlug: string; events: E[] }[] = [];
  for (const e of open) {
    if (first.includes(e)) continue;
    const group = rest.find((g) => g.competitionSlug === e.competitionSlug);
    if (group) group.events.push(e);
    else rest.push({ competitionSlug: e.competitionSlug, events: [e] });
  }
  return { first, rest };
}

type Dated = { slug: string; startsOn: string; endsOn: string };

/** The competitions of the sheet: in progress, to come (soonest first), finished (latest first). */
export function competitionGroups<C extends Dated>(
  competitions: C[],
  today: string,
): { current: C[]; coming: C[]; finished: C[] } {
  const sorted = [...competitions].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  return {
    current: sorted.filter((c) => c.startsOn <= today && today <= c.endsOn),
    coming: sorted.filter((c) => c.startsOn > today),
    finished: sorted.filter((c) => c.endsOn < today).reverse(),
  };
}

/**
 * « Tout ce qui se joue maintenant »: the competitions in progress; between two, every one not
 * finished, so the tab never looks empty while finals are open.
 */
export function nowCompetitions(competitions: Dated[], today: string): string[] {
  const { current, coming } = competitionGroups(competitions, today);
  return (current.length > 0 ? current : coming).map((c) => c.slug);
}
