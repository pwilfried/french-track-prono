import { readinessPercent } from "@/domain/competition";
import { challengeSeasonOf } from "@/domain/frenchtrack";
import type { SeasonCutover } from "@/domain/season";

import type { CompetitionSummary } from "./create-competition";
import type { FrenchTrackRepository } from "./frenchtrack";
import type { EventReader } from "./list-events";

/**
 * Port: what the admin already entered for the events of a competition. Real adapter = Supabase
 * (start lists and odds are public), fake = in memory.
 */
export interface ReadinessReader {
  /** The ids of the competition's events with a start list, and with odds. */
  readiness(competitionSlug: string): Promise<Readiness>;
  /** The same, for the given events only, whatever their competition (#1292). */
  readinessOf(eventIds: string[]): Promise<Readiness>;
}

/** Ids of events with a start list, and with odds. */
export type Readiness = { withStartList: string[]; withOdds: string[] };

/** Where the next competition stands, finals only: players predict finals. */
export type CompetitionReadiness = {
  finals: number;
  withStartList: number;
  withOdds: number;
};

export function getCompetitionReadiness(ports: {
  events: EventReader;
  readiness: Pick<ReadinessReader, "readiness">;
}) {
  return {
    async execute(input: { competitionSlug: string }): Promise<CompetitionReadiness> {
      const [events, ready] = await Promise.all([
        ports.events.listByCompetition(input.competitionSlug),
        ports.readiness.readiness(input.competitionSlug),
      ]);
      const finals = events.filter((e) => e.round === "final");
      const startLists = new Set(ready.withStartList);
      const odds = new Set(ready.withOdds);
      return {
        finals: finals.length,
        withStartList: finals.filter((e) => startLists.has(e.id)).length,
        withOdds: finals.filter((e) => odds.has(e.id)).length,
      };
    },
  };
}

/**
 * How ready each competition is (#1304), by slug: the share of its finals' start list, odds and
 * FrenchTrack pick entered, in percent; null for a competition without a final.
 */
export function listCompetitionsReadiness(ports: {
  readiness: Pick<ReadinessReader, "readinessOf">;
  frenchTrack: Pick<FrenchTrackRepository, "challenges">;
}) {
  return {
    async execute(input: {
      competitions: Pick<CompetitionSummary, "slug" | "finalEvents">[];
      cutover: SeasonCutover;
    }): Promise<Map<string, number | null>> {
      const finals = input.competitions.flatMap((c) => c.finalEvents);
      const seasons = [...new Set(finals.map((e) => challengeSeasonOf(e.startsAt, input.cutover)))];
      const [ready, challenges] = await Promise.all([
        ports.readiness.readinessOf(finals.map((e) => e.id)),
        Promise.all(seasons.map((year) => ports.frenchTrack.challenges(year))),
      ]);
      const startLists = new Set(ready.withStartList);
      const odds = new Set(ready.withOdds);
      const picked = new Set(challenges.flat().map((c) => c.slug));
      return new Map(
        input.competitions.map((c) => [
          c.slug,
          readinessPercent(
            c.finalEvents
              .map(
                (e) =>
                  [startLists.has(e.id), odds.has(e.id), picked.has(e.slug)].filter(Boolean).length,
              )
              .map((ready) => ({ ready })),
          ),
        ]),
      );
    },
  };
}
