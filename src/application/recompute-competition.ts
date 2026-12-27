import { computeEventPoints, type PointsRepository } from "./compute-event-points";
import type { FrenchTrackRepository } from "./frenchtrack";
import { publishGameMoments, type GameMomentRepository } from "./game-moments";
import { publishLeagueMoments, type LeagueMomentRepository } from "./league-moments";
import { computeManagerScores, type ManagerScoreRepository } from "./manager-scores";
import type { RankingRepository } from "./rankings";

type Ports = {
  points: PointsRepository;
  frenchTrack?: FrenchTrackRepository;
  scores: ManagerScoreRepository;
  moments: LeagueMomentRepository;
  /** The big moments of the whole game (#1992); absent: none published. */
  gameMoments?: GameMomentRepository;
  ranking: RankingRepository;
  now?: () => Date;
};

/**
 * « Recalculer tous les points » of a competition (#1215), with its own scale (#1309): the
 * prediction points of every final with a result, in running order (heats have none), then the
 * Manager scores, the leagues' moments and the big moments of the game (#1992) once. Each step replaces what it stored before, and each
 * final is logged as a computation: running it again changes nothing. Run by the admin, or by a correction of the scale (`correctScoringRules`).
 */
export function recomputeCompetition(ports: Ports) {
  return {
    async execute(input: { competitionSlug: string }): Promise<{ finals: number }> {
      const finals = (await ports.points.competitionEvents(input.competitionSlug))
        .filter((e) => e.final && e.withResult)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.eventId.localeCompare(b.eventId));
      for (const { eventId } of finals) await computeEventPoints(ports).execute({ eventId });
      await computeManagerScores(ports).execute(input);
      if (finals.length > 0) {
        await publishLeagueMoments(ports).execute(input);
        if (ports.gameMoments) {
          await publishGameMoments({ gameMoments: ports.gameMoments }).execute(input);
        }
      }
      return { finals: finals.length };
    },
  };
}
