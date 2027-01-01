import type { EventGender } from "@/domain/event";
import { isValidStartList, type DisciplineFit } from "@/domain/start-list";

import { UseCaseError } from "./errors";

/** One athlete on a start list, as the admin types it. */
export type StartListEntry = { athleteId: string; seasonBest: string | null };

/** An athlete the admin can put on a start list. */
export type Candidate = {
  athleteId: string;
  name: string;
  countryCode: string;
  /** The other spellings an admin linked to the athlete; left out when there is none (#2924). */
  variants?: string[];
  /** Whether the athlete runs the event's discipline, as their main one or not. */
  fit: DisciplineFit;
  /** Whether the athlete is entered in the event's competition. */
  entered: boolean;
};

/** An athlete of a start list named on a podium, with how many players named them. */
export type StartListPick = { athleteId: string; name: string; players: number };

/**
 * "athlete_in_use": a removed athlete is ranked, or predicted in a locked event; "to_confirm": a
 * removed athlete is predicted in an open event and the admin did not confirm them (#3049).
 */
export type StartListOutcome = "saved" | "not_admin" | "athlete_in_use" | "to_confirm";

/** What the admin gets back: done, or the athletes players picked, to confirm before they leave. */
export type StartListResult = { saved: true } | { saved: false; toConfirm: StartListPick[] };

/** Port: start lists. Real adapter = Supabase (the admin's own session), fake = in memory. */
export interface StartListRepository {
  /**
   * Every athlete of a gender (all pages, no row cap), with how they fit the discipline and
   * whether they are entered in the event's competition, in any order.
   */
  candidates(gender: EventGender, discipline: string, eventId: string): Promise<Candidate[]>;
  /** The start list of an event, in any order; empty when not entered yet. */
  find(eventId: string): Promise<StartListEntry[]>;
  /**
   * Replaces the start list of an event in one go; any refusal changes nothing. An athlete already
   * predicted leaves only when named in `confirmed`, and never once the event is locked.
   */
  replace(
    eventId: string,
    entries: StartListEntry[],
    confirmed: string[],
  ): Promise<StartListOutcome>;
  /** The athletes of the start list named on a podium, the most named first; empty for a player. */
  picks(eventId: string): Promise<StartListPick[]>;
  /**
   * Puts the athletes ranked `top` or better in a round on the start list of the round it leads
   * to; returns how many joined. An athlete taken off that list stays off (#3169): only `replace`
   * puts them back.
   */
  promote(eventId: string, top: number): Promise<number | "not_admin" | "no_next_round">;
}

const CODES = { not_admin: "NOT_ADMIN", athlete_in_use: "START_LIST_IN_USE" } as const;

/** Every athlete a player picked who is off the new list: what the admin confirms at once. */
export async function picksLeaving(
  startLists: Pick<StartListRepository, "picks">,
  eventId: string,
  kept: string[],
): Promise<StartListResult> {
  const picks = await startLists.picks(eventId);
  return { saved: false, toConfirm: picks.filter((p) => !kept.includes(p.athleteId)) };
}

export function setStartList(ports: { startLists: StartListRepository }) {
  return {
    async execute(input: {
      eventId: string;
      entries: StartListEntry[];
      /** The athletes already predicted the admin agreed to take off the list. */
      confirmed?: string[];
    }): Promise<StartListResult> {
      const entries = input.entries.map((e) => ({
        athleteId: e.athleteId,
        seasonBest: e.seasonBest?.trim() || null,
      }));
      if (!isValidStartList(entries)) throw new UseCaseError("START_LIST_INVALID");
      const outcome = await ports.startLists.replace(input.eventId, entries, input.confirmed ?? []);
      if (outcome === "to_confirm") {
        return picksLeaving(
          ports.startLists,
          input.eventId,
          entries.map((e) => e.athleteId),
        );
      }
      if (outcome !== "saved") throw new UseCaseError(CODES[outcome]);
      return { saved: true };
    },
  };
}
