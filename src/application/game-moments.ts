import {
  gameMoments,
  gameMomentsView,
  seasonMoments,
  type Contender,
  type GameEvening,
  type GameMoment,
  type GameMomentsView,
  type ShownGameMoment,
} from "@/domain/game-moments";

import { seasonBounds } from "@/domain/season";

import { UseCaseError } from "./errors";
import type { SeasonRepository } from "./season";

/**
 * Port: the big moments of the whole game (#1992). Real adapter = Supabase (the admin's
 * computation adds up the evenings and publishes, every signed-in player reads), fake = in memory.
 */
export interface GameMomentRepository {
  /** Each evening of the competition with a final scored, added up over the season. Admin only. */
  evenings(competitionSlug: string): Promise<GameEvening[] | "not_admin">;
  /**
   * Publishes the moments of the evenings given: what they no longer tell is taken out, a fact
   * already published is kept once (updated when it changed). Returns how many are new or
   * changed. Admin only.
   */
  publish(
    competitionSlug: string,
    days: string[],
    moments: GameMoment[],
  ): Promise<number | "not_admin">;
  /**
   * The general ranking of a season over its published competitions: its first three lines and
   * its first two clubs. Admin only.
   */
  season(season: number): Promise<{ podium: Contender[]; clubs: Contender[] } | "not_admin">;
  /**
   * Publishes the moments of the end of a season: what it no longer tells is taken out, a fact
   * already published is kept once. Returns how many are new or changed. Admin only.
   */
  publishSeason(season: number, moments: GameMoment[]): Promise<number | "not_admin">;
  /** The latest moments, latest evening first; a blocked player's are left out. */
  latest(): Promise<ShownGameMoment[]>;
}

/**
 * Once the points of a final are computed, publishes the big moments of each evening of its
 * competition: new n° 1 (general, families, clubs), rare perfect podiums. Run again, it publishes
 * nothing new.
 */
export function publishGameMoments(ports: { gameMoments: GameMomentRepository }) {
  return {
    async execute(input: { competitionSlug: string }): Promise<number> {
      const evenings = await ports.gameMoments.evenings(input.competitionSlug);
      if (evenings === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (evenings.length === 0) return 0;
      const count = await ports.gameMoments.publish(
        input.competitionSlug,
        evenings.map((e) => e.day),
        evenings.flatMap(gameMoments),
      );
      if (count === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return count;
    },
  };
}

/**
 * Once a season is over, publishes its podium and its club of the season, told on its last day
 * (#1992). The draw of the trophies runs it; run again, it publishes nothing new.
 */
export function publishSeasonMoments(ports: {
  gameMoments: GameMomentRepository;
  seasons: SeasonRepository;
}) {
  return {
    async execute(input: { season: number }): Promise<number> {
      const standing = await ports.gameMoments.season(input.season);
      if (standing === "not_admin") throw new UseCaseError("NOT_ADMIN");
      const { endsOn } = seasonBounds(input.season, await ports.seasons.cutover());
      const count = await ports.gameMoments.publishSeason(
        input.season,
        seasonMoments({ season: input.season, day: endsOn, ...standing }),
      );
      if (count === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return count;
    },
  };
}

/** The section « Dans tout le jeu » of the community; null without any moment. */
export function getGameMoments(ports: { gameMoments: GameMomentRepository }) {
  return {
    async execute(): Promise<GameMomentsView | null> {
      return gameMomentsView(await ports.gameMoments.latest());
    },
  };
}
