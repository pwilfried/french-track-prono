import { parseMark, type MarkUnit } from "@/domain/discipline";
import type { MarkRange } from "@/domain/mark-range";
import { emptyPodiumRanks, sheetPodiumState } from "@/domain/official-result";
import {
  outOfRangeMarks,
  performanceProblem,
  podiumFromPerformances,
  tidyPerformances,
  type Performance,
  type PerformanceProblem,
  type PodiumLine,
} from "@/domain/performance";
import { recordGaps, type RecordGap } from "@/domain/record-gap";

import {
  computeEventPoints,
  scoreEvent,
  type PointsRepository,
  type ScoreLine,
} from "./compute-event-points";
import type { PerformanceRepository } from "./enter-performances";
import { UseCaseError, type ErrorCode } from "./errors";
import type { FrenchTrackRepository } from "./frenchtrack";
import { publishGameMoments, type GameMomentRepository } from "./game-moments";
import { publishLeagueMoments, type LeagueMomentRepository } from "./league-moments";
import {
  computeManagerScores,
  type ManagerScoreLine,
  type ManagerScoreRepository,
} from "./manager-scores";
import type { RankingRepository } from "./rankings";

type Ports = {
  performances: PerformanceRepository;
  points: PointsRepository;
  /** On a « Battez FrenchTrack » challenge (#674), its podium is scored too. */
  frenchTrack?: FrenchTrackRepository;
  scores: ManagerScoreRepository;
  moments: LeagueMomentRepository;
  /** The big moments of the whole game (#1992); absent: none published. */
  gameMoments?: GameMomentRepository;
  ranking: RankingRepository;
  now?: () => Date;
};

/** The event of a results sheet: its competition (null: none) and whether players predicted it. */
export type SheetEvent = {
  eventId: string;
  competitionSlug: string | null;
  /** Players predict finals only: a heat has no prediction points. */
  final: boolean;
};

/** What a computation stored: the prediction points of the event, the Manager scores. */
export type SheetComputation = {
  /** Null for a heat. */
  predictions: ScoreLine[] | null;
  /** Every participant of the Manager leagues playing the competition; empty without any. */
  manager: ManagerScoreLine[];
};

const PROBLEMS: Record<PerformanceProblem, ErrorCode> = {
  twice: "PERFORMANCES_INVALID",
  bad_place: "PERFORMANCES_INVALID",
  not_finished: "PERFORMANCES_INVALID",
  mark_missing: "PERFORMANCE_MARK_MISSING",
  bad_mark: "MARK_INVALID",
};

const OUTCOMES = {
  not_admin: "NOT_ADMIN",
  athlete_not_in_event: "ATHLETE_NOT_IN_EVENT",
  cancelled: "EVENT_CANCELLED",
} as const;

/**
 * Everything a results sheet scores, in this order (#665): the prediction points of the event from
 * its podium (the general, league and « Ce soir » rankings read them), then the Manager scores of
 * the competition, which add those prediction points, then the moments of the leagues counting the
 * competition (#671) and the big moments of the whole game (#1992). Each step replaces what it stored before, or keeps a moment already told:
 * running it again changes nothing.
 */
export function recomputeResultSheet(ports: Ports) {
  return {
    async execute(event: SheetEvent): Promise<SheetComputation> {
      const predictions = event.final
        ? await computeEventPoints(ports).execute({ eventId: event.eventId })
        : null;
      const manager = event.competitionSlug
        ? await computeManagerScores(ports).execute({ competitionSlug: event.competitionSlug })
        : [];
      if (predictions && event.competitionSlug) {
        await publishLeagueMoments(ports).execute({ competitionSlug: event.competitionSlug });
        if (ports.gameMoments) {
          await publishGameMoments({ gameMoments: ports.gameMoments }).execute({
            competitionSlug: event.competitionSlug,
          });
        }
      }
      return { predictions, manager };
    },
  };
}

/** What a results sheet is sent with: its event, the unit of its marks, its lines. */
type SheetInput = SheetEvent & {
  unit: MarkUnit;
  /** The plausible marks of the discipline (#2379). */
  range?: MarkRange;
  lines: Performance[];
  /** The admin checked the out-of-range marks and saves them anyway. */
  confirmOutOfRange?: boolean;
};

/** The lines of a sheet, tidied, once checked; the sending and its check refuse the same sheets. */
function checkedLines(input: SheetInput): Performance[] {
  const lines = tidyPerformances(input.lines, input.unit);
  const problem = performanceProblem(lines, input.unit);
  if (problem) throw new UseCaseError(PROBLEMS[problem]);
  if (!input.confirmOutOfRange && outOfRangeMarks(lines, input.unit, input.range).length > 0) {
    throw new UseCaseError("MARK_OUT_OF_RANGE_CONFIRM");
  }
  const podium = sheetPodiumState(lines);
  // Only a final can be cancelled instead (#2302).
  if (podium === "nobody" && input.final) throw new UseCaseError("RESULT_NOBODY_RANKED");
  if (podium === "nobody" || podium === "invalid") throw new UseCaseError("RESULT_INVALID");
  return lines;
}

/** The figures of the check before sending (#1303); `beatFrenchTrack` null without a challenge. */
export type SheetSummary = { scored: number; perfect: number; beatFrenchTrack: number | null };

/** Players scored, perfect podiums, and players who scored strictly more than FrenchTrack. */
export function sheetSummary(lines: ScoreLine[], frenchTrack: number | null): SheetSummary {
  return {
    scored: lines.length,
    perfect: lines.filter((l) => l.reasons.some((r) => r.kind === "perfect_podium")).length,
    beatFrenchTrack:
      frenchTrack === null ? null : lines.filter((l) => l.points > frenchTrack).length,
  };
}

/** The check before sending: the podium, and on a final the points it would give. */
export type SheetPreview = {
  podium: PodiumLine[];
  /** The places nobody took, one or two athletes only being ranked (#2382): a warning. */
  emptyRanks: number[];
  /** The boxes « PB » and « SB » the known records contradict (#2396): a warning. */
  recordGaps: RecordGap[];
  /** The Manager seasons already over whose champion the result may change (#3012): a warning. */
  finishedSeasons: number;
  /** Null on a heat: no prediction points. */
  predictions: ScoreLine[] | null;
  summary: SheetSummary | null;
};

/**
 * « Vérifier avant d'envoyer » (#1303): the sheet is checked as the sending checks it, then the
 * points of the event are computed in memory from its podium, as the database draws it, with
 * nothing written. Sending the same sheet then stores the same points.
 */
export function previewResultSheet(ports: Pick<Ports, "performances" | "points" | "frenchTrack">) {
  return {
    async execute(input: SheetInput): Promise<SheetPreview> {
      const lines = checkedLines(input);
      const podium = podiumFromPerformances(lines);
      const emptyRanks = emptyPodiumRanks(podium);
      const [known, finishedSeasons] = await Promise.all([
        ports.performances.knownRecords(input.eventId),
        ports.performances.finishedSeasons(input.eventId),
      ]);
      if (finishedSeasons === "not_admin") throw new UseCaseError("NOT_ADMIN");
      const gaps = recordGaps(lines, known.records, input.unit, known.day);
      const sheet = { podium, emptyRanks, recordGaps: gaps, finishedSeasons };
      if (!input.final) return { ...sheet, predictions: null, summary: null };
      const event = await ports.points.loadEvent(input.eventId);
      if (!event) throw new UseCaseError("EVENT_NOT_FOUND");
      const results = podium.map(({ athleteId, rank, mark }) => {
        const markValue = mark ? parseMark(mark, input.unit) : null;
        return { athleteId, rank, ...(markValue !== null ? { markValue } : {}) };
      });
      const challenge = await ports.frenchTrack?.challenge(input.eventId);
      const scored = scoreEvent({ ...event, results }, challenge?.podium ?? null);
      return {
        ...sheet,
        predictions: scored.lines,
        summary: sheetSummary(scored.lines, scored.frenchTrack),
      };
    },
  };
}

/**
 * The admin enters the one results sheet of an event (#665): places, marks and records of its
 * athletes, or DNS, DNF, DQ. The official podium of the predictions is drawn from it (places 1 to
 * 3, ties included), then the predictions and the Manager are scored at once. A corrected sheet
 * replaces the previous one and scores everything again. A mark outside the plausible range of the
 * discipline (#702) is saved only once the admin confirms it.
 */
export function saveResultSheet(ports: Ports) {
  return {
    async execute(input: SheetInput): Promise<SheetComputation & { performances: Performance[] }> {
      const lines = checkedLines(input);
      const outcome = await ports.performances.replace(input.eventId, lines);
      if (outcome !== "saved") throw new UseCaseError(OUTCOMES[outcome]);
      const computed = await recomputeResultSheet(ports).execute(input);
      return { performances: lines, ...computed };
    },
  };
}
