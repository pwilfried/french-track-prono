import { startingEntries } from "@/domain/event";

import type { CompetitionEditRepository } from "./edit-competition";
import { UseCaseError } from "./errors";
import { getEvent } from "./get-event";
import type { EventReader } from "./list-events";

/**
 * After the result of a heat or semi-final is saved (#3169): whether athletes of this round are
 * already on the start list of the round it leads to. Saving the result does not change that list,
 * so the admin checks it. Never fails: the result is saved already.
 */
export function nextListToCheck(ports: {
  competitions: Pick<CompetitionEditRepository, "nextRounds">;
  events: EventReader;
}) {
  return {
    async execute(input: { eventSlug: string; athleteIds: string[] }): Promise<boolean> {
      try {
        const rounds = await ports.competitions.nextRounds(input.eventSlug);
        const next = rounds.find((r) => r.chosen);
        if (!next) return false;
        const event = await getEvent(ports).execute({
          competitionSlug: null,
          eventSlug: next.slug,
        });
        return startingEntries(event).some((e) => input.athleteIds.includes(e.athleteId));
      } catch (error) {
        if (error instanceof UseCaseError) return false;
        throw error;
      }
    },
  };
}
