import { missingPerformances, type Performance } from "@/domain/performance";
import type { KnownRecord } from "@/domain/record-gap";
import { placesToEnter, type PlaceGame, type PlacesToEnter } from "@/domain/result-places";

import { UseCaseError } from "./errors";
import type { ManagerScoreRepository } from "./manager-scores";

export type PerformanceOutcome = "saved" | "not_admin" | "athlete_not_in_event" | "cancelled";

/** What decides which games count the places of an event after the podium (#3027). */
export type PlaceScoring = {
  /** A final of athletes: neither a heat nor a relay, whose teams score in no game of athletes. */
  individualFinal: boolean;
  /** The event is in a published Manager express evening. */
  express: boolean;
  /** Its championship has a published « Ma sélection ». */
  nationalTeam: boolean;
};

/**
 * Port: the results sheet of an event (#429, #665), the performances of every athlete. Real adapter
 * = Supabase (the admin's own session), fake = in memory.
 */
export interface PerformanceRepository {
  /** The performances of an event, in any order; empty when not entered yet. Everybody reads. */
  find(eventId: string): Promise<Performance[]>;
  /**
   * The athletes of the event's start list lined up in at least one Manager league for its
   * competition, in any order. Lineups are private: only an admin reads them.
   */
  linedUp(eventId: string): Promise<string[] | "not_admin">;
  /**
   * How many Manager seasons already over play the competition of the event: a corrected result may
   * change their champion (#3012). Admin only.
   */
  finishedSeasons(eventId: string): Promise<number | "not_admin">;
  /** The published games that play the event, for the places they count. Everybody reads. */
  placeScoring(eventId: string): Promise<PlaceScoring>;
  /**
   * The PB and the SB of the start list without this event, in its discipline and on its surface
   * (#2396), and the day of the event (YYYY-MM-DD). Everybody reads them.
   */
  knownRecords(eventId: string): Promise<{ day: string; records: KnownRecord[] }>;
  /**
   * Replaces every performance of an event in one go, only athletes of its start list, and the
   * official podium of the predictions with them: the finishers placed 1 to 3 (#665).
   */
  replace(eventId: string, lines: Performance[]): Promise<PerformanceOutcome>;
}

/**
 * What the admin sees on the results sheet: the performances entered, whether a Manager league
 * plays the competition, who is lined up and who is still missing, and the places the most
 * demanding game counts (#3027). `places` null and no Manager league: the podium is enough (#665).
 */
export function getPerformanceSheet(ports: {
  performances: PerformanceRepository;
  scores: ManagerScoreRepository;
}) {
  return {
    async execute(input: { eventId: string; competitionSlug: string | null }): Promise<{
      performances: Performance[];
      manager: boolean;
      linedUp: string[];
      missing: string[];
      places: PlacesToEnter | null;
    }> {
      const linedUp = await ports.performances.linedUp(input.eventId);
      if (linedUp === "not_admin") throw new UseCaseError("NOT_ADMIN");
      const sheet = input.competitionSlug ? await ports.scores.sheet(input.competitionSlug) : null;
      if (sheet === "not_admin") throw new UseCaseError("NOT_ADMIN");
      const [performances, scoring] = await Promise.all([
        ports.performances.find(input.eventId),
        ports.performances.placeScoring(input.eventId),
      ]);
      const manager = (sheet?.participants.length ?? 0) > 0;
      const games: PlaceGame[] = [];
      if (manager && scoring.individualFinal) games.push("manager");
      if (scoring.express) games.push("manager_express");
      if (scoring.nationalTeam && scoring.individualFinal) games.push("national_team");
      return {
        performances,
        manager,
        linedUp,
        missing: missingPerformances(linedUp, performances),
        places: placesToEnter(games),
      };
    },
  };
}
