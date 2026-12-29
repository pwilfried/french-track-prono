import { AGENDA_HOURS, locksSoon } from "@/domain/admin-agenda";
import { byStart as resultOrder } from "@/domain/admin-backlog";
import {
  EVENINGS_AHEAD_DAYS,
  EVENINGS_PAST_DAYS,
  eveningTab,
  eventSteps,
  type EveningTab,
  type Steps,
} from "@/domain/admin-evenings";
import { competitionDay } from "@/domain/competition";
import { eveningDates, eveningWhen, type EveningWhen } from "@/domain/evening-date";
import { eventPhase } from "@/domain/countdown";
import { challengeSeasonOf } from "@/domain/frenchtrack";
import type { Round } from "@/domain/rounds";
import type { SeasonCutover } from "@/domain/season";

import type { ReadinessReader } from "./competition-readiness";
import type { FrenchTrackRepository } from "./frenchtrack";
import type { BacklogEvent, ResultBacklogReader, UpcomingEvent } from "./result-backlog";

export type AdminEveningsPorts = {
  backlog: Pick<ResultBacklogReader, "listWithoutResult" | "listLockingBetween">;
  readiness: Pick<ReadinessReader, "readinessOf">;
  frenchTrack: Pick<FrenchTrackRepository, "challenges">;
};

/** An event of an evening and its four steps. */
export type EveningRow = {
  event: BacklogEvent;
  steps: Steps;
  /** Its results are in, but this next round still waits for its start list. */
  qualify: Round | null;
  /** Locks in less than 3 hours. */
  urgent: boolean;
};

/** One competition on one evening. */
export type EveningBlock = {
  /** Its competition day: the night until 6 am belongs to the evening before. */
  day: string;
  /** The date to write: the true Paris date of its first event (#3054). */
  date: string;
  when: EveningWhen;
  competitionSlug: string;
  competitionName: string;
  /** A competition not published yet: its evening has no stories. */
  draft: boolean;
  /** Locked events without a result. */
  toEnter: number;
  /** Events of the next 48 hours missing a step, and heats whose qualifiers wait. */
  toPrepare: number;
  rows: EveningRow[];
  /** « Annuler le reste » sits here: the first evening with a final left of a competition begun. */
  cancelRest: boolean;
};

export type AdminEvenings = {
  tabs: Record<EveningTab, EveningBlock[]>;
  /** The oldest evening with results to enter, every competition: its first event and count. */
  enter: { date: string; when: EveningWhen; slug: string; count: number } | null;
};

const DAY = 86_400_000;
const HOUR = 3_600_000;

const byStart = (a: EveningRow, b: EveningRow) =>
  a.event.startsAt.localeCompare(b.event.startsAt) || a.event.slug.localeCompare(b.event.slug);

/**
 * The evenings page (#1301): every competition, evening by evening (Paris, the night until 6 am),
 * each event with its steps (start list, odds, FrenchTrack, result). The window runs a week back
 * and a week ahead; a result left to enter shows however old it is.
 */
export function listAdminEvenings(ports: AdminEveningsPorts) {
  return {
    async execute(input: { now: Date; cutover: SeasonCutover }): Promise<AdminEvenings> {
      const { now } = input;
      const [backlog, window] = await Promise.all([
        ports.backlog.listWithoutResult(now),
        ports.backlog.listLockingBetween(
          new Date(now.getTime() - EVENINGS_PAST_DAYS * DAY),
          new Date(now.getTime() + EVENINGS_AHEAD_DAYS * DAY),
        ),
      ]);
      const events = new Map<string, UpcomingEvent>();
      for (const e of backlog) events.set(e.id, { ...e, previousRounds: [] });
      for (const e of window) events.set(e.id, e);
      const all = [...events.values()];

      const finals = all.filter((e) => e.round === "final");
      const seasons = [...new Set(finals.map((e) => challengeSeasonOf(e.startsAt, input.cutover)))];
      const [ready, challenges] = await Promise.all([
        all.length > 0
          ? ports.readiness.readinessOf(all.map((e) => e.id))
          : { withStartList: [], withOdds: [] },
        Promise.all(seasons.map((year) => ports.frenchTrack.challenges(year))),
      ]);
      const startLists = new Set(ready.withStartList);
      const odds = new Set(ready.withOdds);
      const challenged = new Set(challenges.flat().map((c) => c.slug));

      // Heats all entered, next round without its start list: the qualifiers wait.
      const toQualify = new Map<string, Round>(
        all
          .filter(
            (e) =>
              !e.cancellation &&
              !startLists.has(e.id) &&
              e.previousRounds.every((r) => r.status === "finished"),
          )
          .flatMap((e) =>
            e.previousRounds.filter((r) => r.direct).map((r) => [r.slug, e.round] as const),
          ),
      );
      const horizon = now.getTime() + AGENDA_HOURS * HOUR;

      const blocks = new Map<string, Omit<EveningBlock, "date" | "when">>();
      const resultsLeft = new Map<string, number>();
      for (const { previousRounds, ...event } of all) {
        const locked = eventPhase(now, event.lockAt) === "locked";
        const steps = eventSteps({
          locked,
          final: event.round === "final",
          result: event.status === "finished",
          startList: startLists.has(event.id),
          odds: odds.has(event.id),
          frenchTrack: challenged.has(event.slug),
          cancelled: !!event.cancellation,
          roundsLeft: previousRounds.some((r) => r.status !== "finished"),
        });
        const qualify = toQualify.get(event.slug) ?? null;
        const day = competitionDay(event.startsAt);
        const key = `${day} ${event.competitionSlug}`;
        const block = blocks.get(key) ?? {
          day,
          competitionSlug: event.competitionSlug,
          competitionName: event.competitionName,
          draft: event.competitionDraft ?? false,
          toEnter: 0,
          toPrepare: 0,
          rows: [],
          cancelRest: false,
        };
        blocks.set(key, block);
        block.rows.push({
          event,
          steps,
          qualify,
          urgent: !event.cancellation && locksSoon(event.lockAt, now),
        });
        if (steps.result === "missing") block.toEnter += 1;
        const missingStep = [steps.startList, steps.odds, steps.frenchTrack].includes("missing");
        if (qualify || (missingStep && Date.parse(event.lockAt) <= horizon)) block.toPrepare += 1;
        if (event.status !== "finished") resultsLeft.set(key, (resultsLeft.get(key) ?? 0) + 1);
      }

      const tabs: Record<EveningTab, EveningBlock[]> = { todo: [], upcoming: [], done: [] };
      const ordered = [...blocks.entries()].sort(
        ([, a], [, b]) =>
          a.day.localeCompare(b.day) || a.competitionName.localeCompare(b.competitionName),
      );
      const today = competitionDay(now.toISOString());
      const begun = new Set(
        ordered.filter(([, b]) => b.day <= today).map(([, b]) => b.competitionSlug),
      );
      for (const [key, block] of ordered) {
        block.cancelRest =
          begun.has(block.competitionSlug) &&
          block.rows.some((r) => r.event.round === "final" && r.event.status !== "finished");
        // Once per competition.
        if (block.cancelRest) begun.delete(block.competitionSlug);
        block.rows.sort(byStart);
        const events = block.rows.map((r) => r.event);
        tabs[eveningTab({ ...block, resultsLeft: resultsLeft.get(key) ?? 0 })].push({
          ...block,
          date: eveningDates(events).first,
          when: eveningWhen(events, now),
        });
      }
      tabs.done.reverse();

      const toEnter = all
        .filter((e) => eventPhase(now, e.lockAt) === "locked" && e.status !== "finished")
        .sort(resultOrder);
      const first = toEnter[0];
      const evening = first
        ? toEnter.filter((e) => competitionDay(e.startsAt) === competitionDay(first.startsAt))
        : [];
      return {
        tabs,
        enter: first
          ? {
              date: eveningDates(evening).first,
              when: eveningWhen(evening, now),
              slug: first.slug,
              count: evening.length,
            }
          : null,
      };
    },
  };
}
