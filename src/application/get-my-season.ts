import {
  animalToReach,
  bandPoints,
  playerAnimal,
  type Animal,
  type BandPoints,
} from "@/domain/band";
import { averageCurve, seasonStats, type SeasonStats } from "@/domain/player-season";

import type { MySeasonReader } from "./my-season-data";

/** The season of the profile (#384): place in the general ranking and the figures. */
export type MySeason = {
  /** Null before the first point. */
  rank: number | null;
  /** Players in the general ranking. */
  players: number;
  points: number;
  stats: SeasonStats;
  /** The players' average running total on the events of my curve, one value per point (#1279). */
  average: number[];
  /** The player's animal (#768), null before the first point in a family of the band. */
  animal: Animal | null;
  /** The season's points per family of the band, every animal listed. */
  band: BandPoints[];
  /** The next animal within reach and the points it lacks. */
  toReach: { animal: Animal; points: number } | null;
};

/** The season over every competition, read in one call whatever their number (#1853). */
export function getMySeason(ports: { season: MySeasonReader }) {
  return {
    async execute(input: { userId: string; competitionSlugs: string[] }): Promise<MySeason> {
      const data = await ports.season.read(input.userId, input.competitionSlugs);
      const stats = seasonStats(data.lines, data.predictedEventIds.length);
      return {
        rank: data.rank,
        players: data.players,
        points: data.points,
        stats,
        average: averageCurve(
          stats.curve.map((p) => p.eventId),
          data.computedEvents,
          data.players,
        ),
        animal: playerAnimal(data.lines),
        band: bandPoints(data.lines),
        toReach: animalToReach(data.lines),
      };
    },
  };
}
