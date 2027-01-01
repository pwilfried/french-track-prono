import { OTHER_ATHLETE } from "@/domain/podium-draft";
import type { PodiumGap } from "@/domain/podium-gap";

import type { PointsRepository } from "./compute-event-points";
import type { AthleteName, AthleteReader } from "./get-athlete";
import type { Prediction, PredictionRepository } from "./save-prediction";

export function listMyPredictions(ports: { predictions: PredictionRepository }) {
  return {
    async execute(input: { userId: string; competitionSlug: string }): Promise<Prediction[]> {
      return ports.predictions.listForCompetition(input.userId, input.competitionSlug);
    },
  };
}

/** What a scored podium got right: athletes in their place, on the podium, all three. */
export type PodiumHits = { exact: number; onPodium: number; perfect: boolean };

/**
 * My mark on one event of the list: predicted, the points won with
 * what the podium got right, null until computed, and my podium, 1st to 3rd (#800); null for
 * « autre athlète » or an athlete no longer listed.
 */
export type MyEventMark = {
  eventId: string;
  points: number | null;
  hits: PodiumHits | null;
  podium: (AthleteName | null)[];
  /** The athletes of it to replace (#3050): the podium is incomplete; empty most often. */
  gaps: PodiumGap[];
};

/** My predictions in a competition with their points, null until computed (#488). */
export function listMyEventMarks(ports: {
  predictions: PredictionRepository;
  points: Pick<PointsRepository, "listMine">;
  athletes: Pick<AthleteReader, "namesOf">;
}) {
  return {
    async execute(input: { userId: string; competitionSlug: string }): Promise<MyEventMark[]> {
      const [mine, scores, gaps] = await Promise.all([
        ports.predictions.listForCompetition(input.userId, input.competitionSlug),
        ports.points.listMine(input.userId, input.competitionSlug),
        ports.predictions.listGaps(input.userId),
      ]);
      const lineOf = new Map(scores.map((l) => [l.eventId, l]));
      // Every athlete of my podiums, read in one go.
      const ids = new Set(
        mine.flatMap(({ podium }) => [podium.first, podium.second, podium.third]),
      );
      ids.delete(OTHER_ATHLETE);
      const nameOf = new Map(
        (ids.size > 0 ? await ports.athletes.namesOf([...ids]) : []).map((a) => [a.athleteId, a]),
      );
      return mine.map((p) => {
        const line = lineOf.get(p.eventId);
        const count = (kind: string) => line?.reasons.filter((r) => r.kind === kind).length ?? 0;
        return {
          eventId: p.eventId,
          points: line?.points ?? null,
          hits: line
            ? {
                exact: count("exact"),
                onPodium: count("on_podium"),
                perfect: count("perfect_podium") > 0,
              }
            : null,
          podium: [p.podium.first, p.podium.second, p.podium.third].map(
            (id) => nameOf.get(id) ?? null,
          ),
          gaps: gaps.filter((g) => g.eventId === p.eventId),
        };
      });
    },
  };
}

/**
 * How many podiums the player has predicted in the competitions given: none makes a new player
 * (#476), exactly one shows « Ton premier podium est posé ! » (#540).
 */
export function countPredictions(ports: { predictions: PredictionRepository }) {
  return {
    async execute(input: { userId: string; competitionSlugs: string[] }): Promise<number> {
      const lists = await Promise.all(
        input.competitionSlugs.map((slug) =>
          ports.predictions.listForCompetition(input.userId, slug),
        ),
      );
      return lists.reduce((total, list) => total + list.length, 0);
    },
  };
}
