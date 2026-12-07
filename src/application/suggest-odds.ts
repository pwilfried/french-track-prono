import { eventPhase } from "@/domain/countdown";
import type { Discipline } from "@/domain/discipline";
import type { EventDetail } from "@/domain/event";
import { suggestOdds, type OddsSuggestion } from "@/domain/odds-suggestion";

import type { ReadinessReader } from "./competition-readiness";
import { UseCaseError } from "./errors";
import type { EventReader } from "./list-events";
import type { AthleteMarks, OddsRepository } from "./set-event-odds";

/**
 * The odds the back-office suggests for an event (#1212), from the PR and SB of its start list;
 * the SB of the entry when the athlete page has none, as the odds page shows it.
 */
export function eventOddsSuggestion(input: {
  event: Pick<EventDetail, "discipline" | "gender" | "entries">;
  marks: Map<string, AthleteMarks>;
  disciplines: Discipline[];
}): OddsSuggestion {
  const { event, marks } = input;
  const entrants = event.entries.map((e) => ({
    athleteId: e.athleteId,
    pr: marks.get(e.athleteId)?.pr ?? null,
    sb: marks.get(e.athleteId)?.sb ?? e.seasonBest,
  }));
  const discipline = input.disciplines.find((d) => d.name === event.discipline);
  if (!discipline) return { odds: null, withoutMark: entrants.map((e) => e.athleteId) };
  return suggestOdds(entrants, discipline, event.gender);
}

/**
 * The admin applies the suggested odds to a competition at once (#1212): only the finals still
 * open, with a start list and without odds. Finals with odds or locked are never touched; a final
 * nobody on the start list has a mark for is counted in `withoutMark`, for the admin to complete.
 * Each save goes to the admin history like a save by hand.
 */
export function applySuggestedOdds(ports: {
  events: EventReader;
  readiness: Pick<ReadinessReader, "readiness">;
  odds: OddsRepository;
}) {
  return {
    async execute(input: {
      competitionSlug: string;
      disciplines: Discipline[];
      now: Date;
    }): Promise<{ priced: number; withoutMark: number }> {
      const [events, ready] = await Promise.all([
        ports.events.listByCompetition(input.competitionSlug),
        ports.readiness.readiness(input.competitionSlug),
      ]);
      const startLists = new Set(ready.withStartList);
      const withOdds = new Set(ready.withOdds);
      const todo = events.filter(
        (e) =>
          e.round === "final" &&
          startLists.has(e.id) &&
          !withOdds.has(e.id) &&
          eventPhase(input.now, e.lockAt) === "open",
      );
      let priced = 0;
      let withoutMark = 0;
      for (const summary of todo) {
        const [event, marks] = await Promise.all([
          ports.events.findBySlug(input.competitionSlug, summary.slug),
          ports.odds.marks(summary.id),
        ]);
        if (!event || event.entries.length === 0) continue;
        const { odds } = eventOddsSuggestion({
          event,
          marks: new Map(marks.map((m) => [m.athleteId, m])),
          disciplines: input.disciplines,
        });
        if (!odds) {
          withoutMark += 1;
          continue;
        }
        const outcome = await ports.odds.save(summary.id, odds);
        if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
        // Locked in the meantime: left as it is, like any locked final.
        if (outcome === "saved") priced += 1;
      }
      return { priced, withoutMark };
    },
  };
}
