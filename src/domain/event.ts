import type { DisciplineFamily, MarkUnit } from "./discipline";
import type { Cancellation } from "./event-cancellation";
import type { MarkRange } from "./mark-range";
import type { Round } from "./rounds";

export type EventGender = "F" | "M" | "X";
export type EventStatus = "upcoming" | "live" | "finished";

export type EventSummary = {
  id: string;
  slug: string;
  discipline: string;
  gender: EventGender;
  /** ISO 8601, UTC. */
  startsAt: string;
  /** ISO 8601, UTC. Predictions close at this time. */
  lockAt: string;
  isFeatured: boolean;
  status: EventStatus;
  /** Heat, quarter, semi-final or final. Players predict finals only. */
  round: Round;
  /** The first of the official result (a tie: the first by name); null or absent before it. */
  winner?: EventWinner | null;
  /** Set once the admin cancelled it (#2302): it is then « finished », without a result. */
  cancellation?: Cancellation | null;
  /**
   * A final closed as long as a round before it has no result (`awaitsRounds`, ./rounds). Told by
   * the list of a competition; the page of one event reads its `previousRounds`.
   */
  awaitsRounds?: boolean;
};

/** Takes podiums at `now`: its lock is to come, and it is not cancelled. */
export function isOpenEvent(
  event: Pick<EventSummary, "lockAt" | "cancellation">,
  now: Date,
): boolean {
  return !event.cancellation && Date.parse(event.lockAt) > now.getTime();
}

export type EventWinner = { name: string; countryCode: string };

/** Orders events by start time, then by slug so the order is stable. */
export function compareEvents(a: EventSummary, b: EventSummary): number {
  const byStart = Date.parse(a.startsAt) - Date.parse(b.startsAt);
  if (byStart !== 0) return byStart;
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

type AthleteRef = { athleteId: string; slug: string; name: string; countryCode: string };

/** An athlete on the start list of an event. */
export type Entry = AthleteRef & { seasonBest: string | null };

/** One line of the official result. Tied athletes share the same rank. */
export type ResultLine = AthleteRef & { rank: number; mark: string | null };

export type EventDetail = EventSummary & {
  entries: Entry[];
  /** Who left the start list once players had predicted (#3049). */
  withdrawn?: { athleteId: string; name: string }[];
  results: ResultLine[];
  /** The disciplines of a combined event (decathlon...), in order; empty for a single event. */
  subDisciplines: string[];
  /** The rounds to run before this one (heats, semi-finals...), in running order, with their results. */
  previousRounds: PreviousRound[];
  /** Its competition plays with odds: predictions open once the admin has set them. */
  oddsRequired?: boolean;
  /** The competition it belongs to (event slugs are unique across competitions). */
  competitionSlug?: string;
  /** How its discipline measures a mark, its family and its plausible marks (#2379). */
  markUnit?: MarkUnit;
  markFamily?: DisciplineFamily;
  markRange?: MarkRange;
};

/** A round leading to an event, as its page shows it. */
export type PreviousRound = {
  slug: string;
  /** It leads straight to the event, not through another round. */
  direct: boolean;
  round: Round;
  status: EventStatus;
  results: ResultLine[];
};

/** Orders result lines by rank, then by name so the order of tied athletes is stable. */
export function compareResults(a: ResultLine, b: ResultLine): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

/** The winner of an event: the first of its result, the first by name in a tie; null before it. */
export function winnerOf(results: readonly ResultLine[]): EventWinner | null {
  const first = [...results].sort(compareResults)[0];
  return first ? { name: first.name, countryCode: first.countryCode } : null;
}

/**
 * The start list without the athletes who withdrew: an athlete of a published Manager express
 * evening keeps their entry when they leave (#2410).
 */
export function startingEntries(event: Pick<EventDetail, "entries" | "withdrawn">): Entry[] {
  const gone = new Set(event.withdrawn?.map((a) => a.athleteId));
  return event.entries.filter((e) => !gone.has(e.athleteId));
}

/** The names a podium of the event may show: its entries, and who withdrew since (#3049). */
export function podiumNames(
  event: Pick<EventDetail, "entries" | "withdrawn">,
): Map<string, string> {
  return new Map([...event.entries, ...(event.withdrawn ?? [])].map((a) => [a.athleteId, a.name]));
}
