// The signed-in player's home (#346): the next final to predict and the next ones after it.
import { daysBetween, daysUntil, utcToParis, parisDay } from "./competition";
import { eveningWhen } from "./evening-date";
import { compareEvents, isOpenEvent, type EventSummary } from "./event";
import type { EveningRecap } from "./ranking";

export type OpenFinal = EventSummary & { predicted: boolean };

/**
 * The finals open to predictions (lock in the future, every round before them run), in start
 * order, each marked predicted or not.
 */
export function openFinals(
  events: EventSummary[],
  predictedEventIds: Set<string>,
  now: Date,
): OpenFinal[] {
  return events
    .filter((event) => event.round === "final" && isOpenEvent(event, now) && !event.awaitsRounds)
    .sort(compareEvents)
    .map((event) => ({ ...event, predicted: predictedEventIds.has(event.id) }));
}

/** When the other finals start, relative to now, for « N autres finales … »; `day` is the true Paris date (#3054). */
export type SameDayWhen =
  { when: "evening" | "today" | "tomorrow" } | { when: "later"; day: string };

/** Tonight from 18:00 Paris time (the night until 6 am still belongs to the evening before). */
export function sameDayWhen(startsAt: string, now: Date): SameDayWhen {
  const evening = eveningWhen([{ startsAt }], now);
  if (evening === "tomorrow") return { when: "tomorrow" };
  if (evening === "other") return { when: "later", day: parisDay(startsAt) };
  const hour = Number(utcToParis(startsAt).slice(11, 13));
  return { when: hour >= 18 || hour < 6 ? "evening" : "today" };
}

/** The one thing the signed-in player's home puts first (#526, « Ta prochaine action »). */
export type NextAction<C> =
  | {
      kind: "predict";
      final: EventSummary;
      /** Other open finals left to predict, starting the same day (Paris time). */
      sameDay: number;
    }
  /** Only finals still closed are left (#3145): the first to start, waiting for its rounds. */
  | { kind: "waiting"; final: EventSummary }
  | { kind: "competition"; competition: C; daysLeft: number };

/** The open finals the player has not predicted, the closest to their lock first. */
const finalsToPredict = (events: EventSummary[], predicted: Set<string>, now: Date) =>
  openFinals(events, predicted, now)
    .filter((final) => !final.predicted)
    .sort((a, b) => Date.parse(a.lockAt) - Date.parse(b.lockAt) || compareEvents(a, b));

/**
 * An open final the player has not predicted: first among `events` (the competitions of their
 * leagues), else among `otherEvents` (any other competition, it counts in the general ranking),
 * the closest to its lock each time; else what starts first, a final waiting for its rounds or the
 * next competition; null when there is none.
 * `competitionOf` tells the competition of an event, so « autres finales » counts only its own.
 */
export function nextAction<C extends { startsOn: string }>(input: {
  events: EventSummary[];
  otherEvents?: EventSummary[];
  competitionOf?: (eventId: string) => string;
  predicted: Set<string>;
  competitions: C[];
  now: Date;
}): NextAction<C> | null {
  const {
    events,
    otherEvents = [],
    competitionOf = () => "",
    predicted,
    competitions,
    now,
  } = input;
  for (const pool of [events, otherEvents]) {
    const toPredict = finalsToPredict(pool, predicted, now);
    const [final] = toPredict;
    if (!final) continue;
    const day = parisDay(final.startsAt);
    const sameDay = toPredict.filter(
      (f) =>
        f !== final &&
        parisDay(f.startsAt) === day &&
        competitionOf(f.id) === competitionOf(final.id),
    ).length;
    return { kind: "predict", final, sameDay };
  }

  const today = now.toISOString().slice(0, 10);
  const [competition] = competitions
    .filter((c) => c.startsOn > today)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const [waiting] = [...events, ...otherEvents]
    .filter((e) => e.awaitsRounds && isOpenEvent(e, now) && !predicted.has(e.id))
    .sort(compareEvents);
  if (waiting && (!competition || parisDay(waiting.startsAt) < competition.startsOn)) {
    return { kind: "waiting", final: waiting };
  }
  return competition
    ? { kind: "competition", competition, daysLeft: daysUntil(competition.startsOn, today) }
    : null;
}

/** The league « Toi et tes potes » opens on: the one where the player ranks best, the first on a tie. */
export function mainLeague(leagues: { id: string; recap: { rank: number } }[]): string | null {
  let best: (typeof leagues)[number] | null = null;
  for (const league of leagues) if (!best || league.recap.rank < best.recap.rank) best = league;
  return best?.id ?? null;
}

/** When the last evening with points was, from today: tonight, last night or an older one. */
export type EveningWhen = "tonight" | "yesterday" | "earlier";

/**
 * What moved for the player over the last evening of a league (#1451, « Toi et tes potes »): who
 * passed them (the best placed, the others counted) and the points to the one just ahead, else
 * the places won, else the place held. Alone in the league: said so. Null before any evening, or
 * when the player was not ranked before it (they just joined).
 */
export type EveningNews =
  | { kind: "passed"; pseudo: string; others: number; gap: number; when: EveningWhen }
  | { kind: "gained"; places: number; when: EveningWhen }
  | { kind: "held"; when: EveningWhen }
  | { kind: "alone" };

export function eveningNews(recap: EveningRecap, today: string): EveningNews | null {
  if (recap.players <= 1) return { kind: "alone" };
  if (recap.day === null || recap.rankBefore === null) return null;
  const gap = daysBetween(recap.day, today);
  const when: EveningWhen = gap <= 0 ? "tonight" : gap === 1 ? "yesterday" : "earlier";
  const [first, ...others] = recap.passedBy;
  if (first) {
    return {
      kind: "passed",
      pseudo: first.pseudo,
      others: others.length,
      gap: recap.gap ?? 0,
      when,
    };
  }
  if (recap.rank < recap.rankBefore) {
    return { kind: "gained", places: recap.rankBefore - recap.rank, when };
  }
  return { kind: "held", when };
}

/** The slug of the final a visitor's « Faire mon premier prono » leads to (#439); null when none. */
export function firstFinalToPredict(events: EventSummary[], now: Date): string | null {
  return openFinals(events, new Set(), now)[0]?.slug ?? null;
}
