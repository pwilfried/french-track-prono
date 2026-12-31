import {
  AGENDA_HOURS,
  agendaWhen,
  locksSoon,
  sortTodo,
  type AgendaWhen,
  type TodoLevel,
} from "@/domain/admin-agenda";
import { competitionDay } from "@/domain/competition";
import { eveningDates } from "@/domain/evening-date";
import { challengeSeasonOf } from "@/domain/frenchtrack";
import type { SeasonCutover } from "@/domain/season";

import { getAdminTodo, type AdminTodoPorts } from "./admin-todo";
import type { ReadinessReader } from "./competition-readiness";
import type { AthleteAdminRepository } from "./edit-athlete";
import type { FrenchTrackRepository } from "./frenchtrack";
import type { ResultBacklogReader, UpcomingEvent } from "./result-backlog";

export type AdminAgendaPorts = AdminTodoPorts & {
  backlog: Pick<ResultBacklogReader, "listWithoutResult" | "listLockingBetween">;
  readiness: Pick<ReadinessReader, "readinessOf">;
  frenchTrack: Pick<FrenchTrackRepository, "challenges">;
  /** The athletes the Wikidata script could not link alone, and the record gaps (#1319). */
  athletes: Pick<AthleteAdminRepository, "listToReview" | "openRecordGaps">;
};

/** What an event still needs, and the event page that sets it. */
export type AgendaAction = {
  kind: "promote" | "prepare" | "odds" | "challenge";
  /** The event to open: the heat to qualify from, or the event itself. */
  slug: string;
};

/** An event of the next 48 hours and what is ready; null when it does not apply (not a final). */
export type AgendaEntry = {
  event: UpcomingEvent;
  /** Locks in less than 3 hours. */
  urgent: boolean;
  startList: boolean;
  odds: boolean | null;
  /** FrenchTrack (the « Témoin d'or » account) has picked its podium. */
  frenchTrack: boolean | null;
  action: AgendaAction | null;
};

/** An evening: `day` is its competition day, `date` the true Paris date of its first event (#3054). */
export type AgendaDay = { day: string; date: string; when: AgendaWhen; entries: AgendaEntry[] };

export const TODO_KINDS = [
  "results",
  "odds",
  "nextRound",
  "challenges",
  "reports",
  "athletes",
  "recordGaps",
  "clubs",
  "ideas",
] as const;
export type TodoKind = (typeof TODO_KINDS)[number];

/**
 * One line of « À faire »; `target` is the event slug to open first, when there is one (the
 * athlete slug for a record gap).
 */
export type TodoLine = { kind: TodoKind; level: TodoLevel; count: number; target: string | null };

export type AdminAgenda = {
  /** The evenings of the next 48 hours, every competition; null when they could not be read. */
  next48h: AgendaDay[] | null;
  /** What waits, most urgent first, without the lines at zero. */
  todo: TodoLine[];
  /** A source of the list could not be read: an empty list does not mean all is done. */
  partial: boolean;
};

const HOUR = 3_600_000;

async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

/** The events of the window, each with what is ready: one read for them all, one per season. */
async function prepare(
  ports: AdminAgendaPorts,
  now: Date,
  cutover: SeasonCutover,
): Promise<AgendaEntry[]> {
  // A cancelled event asks for nothing any more (#2302).
  const events = (
    await ports.backlog.listLockingBetween(now, new Date(now.getTime() + AGENDA_HOURS * HOUR))
  ).filter((e) => !e.cancellation);
  const finals = events.filter((e) => e.round === "final");
  const seasons = [...new Set(finals.map((e) => challengeSeasonOf(e.startsAt, cutover)))];
  // Only the events of the window: a competition can hold hundreds of events.
  const [ready, challenges] = await Promise.all([
    events.length > 0
      ? ports.readiness.readinessOf(events.map((e) => e.id))
      : { withStartList: [], withOdds: [] },
    Promise.all(seasons.map((year) => ports.frenchTrack.challenges(year))),
  ]);
  const startLists = new Set(ready.withStartList);
  const odds = new Set(ready.withOdds);
  const challenged = new Set(challenges.flat().map((c) => c.slug));

  return events.map((event) => {
    const isFinal = event.round === "final";
    const startList = startLists.has(event.id);
    const withOdds = isFinal ? odds.has(event.id) : null;
    const frenchTrack = isFinal ? challenged.has(event.slug) : null;
    const heats = event.previousRounds.filter((r) => r.direct);
    const promoteFrom =
      !startList && heats.length > 0 && heats.every((r) => r.status === "finished")
        ? heats[0]!.slug
        : null;
    const action: AgendaAction | null = promoteFrom
      ? { kind: "promote", slug: promoteFrom }
      : !startList
        ? { kind: "prepare", slug: event.slug }
        : withOdds === false
          ? { kind: "odds", slug: event.slug }
          : frenchTrack === false
            ? { kind: "challenge", slug: event.slug }
            : null;
    return {
      event,
      urgent: locksSoon(event.lockAt, now),
      startList,
      odds: withOdds,
      frenchTrack,
      action,
    };
  });
}

const byLock = (a: AgendaEntry, b: AgendaEntry) =>
  a.event.lockAt.localeCompare(b.event.lockAt) || a.event.slug.localeCompare(b.event.slug);

/** The entries by evening of competition (Paris time), each evening in lock order. */
function byEvening(entries: AgendaEntry[], now: Date): AgendaDay[] {
  const days = new Map<string, AgendaEntry[]>();
  for (const entry of [...entries].sort(byLock)) {
    const day = competitionDay(entry.event.startsAt);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, list]) => {
      const events = list.map((entry) => entry.event);
      return {
        day,
        date: eveningDates(events).first,
        when: agendaWhen(events, now),
        entries: list,
      };
    });
}

/** The lines the window gives: odds missing, next rounds to qualify, challenges to set. */
function windowLines(entries: AgendaEntry[]): TodoLine[] {
  const sorted = [...entries].sort(byLock);
  const noOdds = sorted.filter((e) => e.odds === false);
  const promote = sorted.filter((e) => e.action?.kind === "promote");
  const challenges = sorted.filter((e) => e.startList && e.frenchTrack === false);
  return [
    {
      kind: "odds",
      level: noOdds.some((e) => e.urgent) ? "urgent" : "todo",
      count: noOdds.length,
      target: noOdds[0]?.event.slug ?? null,
    },
    {
      kind: "nextRound",
      level: "todo",
      count: promote.length,
      target: promote[0]?.action?.slug ?? null,
    },
    {
      kind: "challenges",
      level: "todo",
      count: challenges.length,
      target: challenges[0]?.event.slug ?? null,
    },
  ];
}

/**
 * The back-office home (#1292): the locks of the next 48 hours of every competition, with what
 * each event still needs, and a single to-do list sorted by urgency. A source that cannot be read
 * leaves its block or its line out.
 */
export function getAdminAgenda(ports: AdminAgendaPorts) {
  return {
    async execute(input: { now: Date; cutover: SeasonCutover }): Promise<AdminAgenda> {
      const [entries, counters, toLink, gaps] = await Promise.all([
        orNull(() => prepare(ports, input.now, input.cutover)),
        getAdminTodo(ports).execute({ now: input.now }),
        orNull(() => ports.athletes.listToReview()),
        orNull(() => ports.athletes.openRecordGaps()),
      ]);
      const line = (kind: TodoKind, level: TodoLevel, count: number | null): TodoLine[] =>
        count === null ? [] : [{ kind, level, count, target: null }];
      const lines: TodoLine[] = [
        ...line("results", "urgent", counters.results),
        ...(entries ? windowLines(entries) : []),
        ...line("reports", "info", counters.reports),
        ...line("athletes", "info", toLink?.length ?? null),
        ...(gaps === null
          ? []
          : [
              {
                kind: "recordGaps" as const,
                level: "todo" as const,
                count: gaps.length,
                target: [...gaps].sort((a, b) => a.name.localeCompare(b.name))[0]?.slug ?? null,
              },
            ]),
        ...line("clubs", "info", counters.clubs),
        ...line("ideas", "info", counters.ideas),
      ];
      const partial =
        entries === null ||
        toLink === null ||
        gaps === null ||
        Object.values(counters).some((count) => count === null);
      return {
        next48h: entries ? byEvening(entries, input.now) : null,
        todo: sortTodo(lines, TODO_KINDS),
        partial,
      };
    },
  };
}
