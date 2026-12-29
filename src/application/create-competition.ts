import type { CompetitionScope, CompetitionVenue } from "@/domain/competition";
import {
  competitionSlug,
  competitionVenue,
  eventSlug,
  isValidCompetition,
  parisToUtc,
} from "@/domain/competition";
import type { EventGender } from "@/domain/event";
import { ROUNDS, type Round } from "@/domain/rounds";

import { UseCaseError } from "./errors";

export type CompetitionSummary = {
  slug: string;
  name: string;
  scope: CompetitionScope;
  venue: CompetitionVenue;
  /** "championnat", "diamond-league"…; none for a competition typed in the back-office. */
  level: string | null;
  city: string | null;
  countryCode: string | null;
  startsOn: string;
  endsOn: string;
  events: number;
  /** The finals among them: the events players predict. */
  finals: number;
  entered: number;
  /** The events with an official result (#1225): the season shown moves at the first one. */
  withResults: number;
  /** An admin forced it « À la une » (#1304); the app ignores it once the competition is over. */
  featured: boolean;
  /** The finals, to tell how ready the competition is. */
  finalEvents: { id: string; slug: string; startsAt: string }[];
  /**
   * ISO 8601, UTC: the first lock, kept once passed when an event is then added, moved or deleted
   * (#2548), always one typed in time (#2565); null until then: the earliest lock of the events
   * counts. For the scale, an older lock typed late but before this one goes first while it stays in
   * place (#2604).
   */
  firstLockAt: string | null;
  /** A draft (#1305): players and visitors see nothing of it until an admin publishes it. */
  draft: boolean;
};

export type CompetitionEvent = {
  slug: string;
  discipline: string;
  gender: EventGender;
  round: Round;
  /** ISO 8601, UTC. */
  startsAt: string;
  entries: number;
  /** Its race has several next rounds and the admin has not chosen where it leads (#3048). */
  nextToChoose?: boolean;
  /** The event has an official result (#1663). */
  finished: boolean;
  /** The event is cancelled (#2302): no story of it. */
  cancelled: boolean;
  /** Who is on the start list (#1306), by name: the « Engagés » tab lists them per event. */
  entrants: { athleteId: string; name: string; countryCode: string }[];
};

export type EnteredAthlete = {
  athleteId: string;
  slug: string;
  name: string;
  countryCode: string;
  gender: EventGender;
};

export type CompetitionFile = CompetitionSummary & {
  eventList: CompetitionEvent[];
  athletes: EnteredAthlete[];
};

/** Port: competitions in the back-office. Real adapter = Supabase (admin session), fake = memory. */
export interface CompetitionAdminRepository {
  list(): Promise<CompetitionSummary[]>;
  /** Forces a competition « À la une », or lets go of the forced one (null). Logged. */
  setFeatured(slug: string | null): Promise<"saved" | "not_admin" | "unknown">;
  find(slug: string): Promise<CompetitionFile | null>;
  /** Creates a draft; returns the slug kept (a number is added when taken). */
  create(
    c: Omit<
      CompetitionSummary,
      | "events"
      | "finals"
      | "entered"
      | "withResults"
      | "level"
      | "featured"
      | "finalEvents"
      | "firstLockAt"
      | "draft"
    >,
  ): Promise<string | "not_admin">;
  /** Returns the slug kept (a number is added when taken). */
  addEvent(
    competition: string,
    event: {
      slug: string;
      discipline: string;
      gender: EventGender;
      round: Round;
      startsAt: string;
      lockAt: string;
    },
  ): Promise<string | "not_admin" | "unknown">;
  /** Enters or withdraws an athlete; one on a start list cannot be withdrawn (`in_use`). */
  setAthlete(
    competition: string,
    athleteId: string,
    entered: boolean,
  ): Promise<"saved" | "not_admin" | "in_use">;
  /** Shows a draft to players; a published competition stays published. */
  publish(slug: string): Promise<"published" | "not_admin" | "unknown">;
}

const denied = (outcome: string) => {
  if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
};

/** The admin creates a competition, as a draft (#1305); returns its slug. */
export function createCompetition(ports: { competitions: CompetitionAdminRepository }) {
  return {
    async execute(input: {
      name: string;
      scope: string;
      /** « indoor » or « outdoor »; outdoor when none is given. */
      venue?: string;
      city: string;
      countryCode: string;
      startsOn: string;
      endsOn: string;
    }): Promise<string> {
      const countryCode = input.countryCode.trim().toUpperCase();
      if (!isValidCompetition(input) || (countryCode && !/^[A-Z]{3}$/.test(countryCode))) {
        throw new UseCaseError("COMPETITION_INVALID");
      }
      const slug = await ports.competitions.create({
        slug: competitionSlug(input.name, input.startsOn),
        name: input.name.trim(),
        scope: input.scope as CompetitionScope,
        venue: competitionVenue(input.venue) as CompetitionVenue,
        city: input.city.trim() || null,
        countryCode: countryCode || null,
        startsOn: input.startsOn,
        endsOn: input.endsOn,
      });
      denied(slug);
      return slug;
    },
  };
}

/**
 * The admin adds an event, its time typed in Paris time whatever the country; predictions lock
 * `lockMinutes` before the start.
 */
export function addCompetitionEvent(ports: { competitions: CompetitionAdminRepository }) {
  return {
    async execute(input: {
      competition: string;
      discipline: string;
      gender: string;
      round: string;
      localStart: string;
      lockMinutes: number;
    }): Promise<string> {
      if (
        !input.discipline ||
        !["F", "M", "X"].includes(input.gender) ||
        !ROUNDS.includes(input.round as Round) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.localStart) ||
        !Number.isInteger(input.lockMinutes) ||
        input.lockMinutes < 0
      ) {
        throw new UseCaseError("EVENT_INVALID");
      }
      const startsAt = parisToUtc(input.localStart);
      const slug = await ports.competitions.addEvent(input.competition, {
        slug: eventSlug(input.competition, input.gender, input.discipline, input.round),
        discipline: input.discipline,
        gender: input.gender as EventGender,
        round: input.round as Round,
        startsAt,
        lockAt: new Date(Date.parse(startsAt) - input.lockMinutes * 60000).toISOString(),
      });
      denied(slug);
      if (slug === "unknown") throw new UseCaseError("COMPETITION_NOT_FOUND");
      return slug;
    },
  };
}

/**
 * The admin adds the events of a pasted timetable (#1209), each with the same lock delay. Every
 * line is checked first: one invalid line adds nothing.
 */
export function addCompetitionEvents(ports: { competitions: CompetitionAdminRepository }) {
  const one = addCompetitionEvent(ports);
  return {
    async execute(input: {
      competition: string;
      events: { discipline: string; gender: string; round: string; localStart: string }[];
      lockMinutes: number;
    }): Promise<number> {
      if (input.events.length === 0 || input.events.length > 200) {
        throw new UseCaseError("EVENT_INVALID");
      }
      for (const e of input.events) {
        if (
          !e.discipline ||
          !["F", "M", "X"].includes(e.gender) ||
          !ROUNDS.includes(e.round as Round) ||
          !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(e.localStart)
        ) {
          throw new UseCaseError("EVENT_INVALID");
        }
      }
      for (const e of input.events) {
        await one.execute({ competition: input.competition, lockMinutes: input.lockMinutes, ...e });
      }
      return input.events.length;
    },
  };
}

/** The admin enters an athlete in a competition, or withdraws them. */
export function setCompetitionAthlete(ports: { competitions: CompetitionAdminRepository }) {
  return {
    async execute(input: { competition: string; athleteId: string; entered: boolean }) {
      const outcome = await ports.competitions.setAthlete(
        input.competition,
        input.athleteId,
        input.entered,
      );
      denied(outcome);
      if (outcome === "in_use") throw new UseCaseError("ATHLETE_ON_START_LIST");
    },
  };
}

/** The admin publishes a draft competition: players see it and predict it (#1305). */
export function publishCompetition(ports: { competitions: CompetitionAdminRepository }) {
  return {
    async execute(input: { slug: string }) {
      const outcome = await ports.competitions.publish(input.slug);
      denied(outcome);
      if (outcome === "unknown") throw new UseCaseError("COMPETITION_NOT_FOUND");
    },
  };
}

/**
 * « Dupliquer » (#1306): a new draft with the same place, dates, events (same times, lock five
 * minutes before) and entered athletes. Start lists and results are not copied. Returns its slug.
 */
export function duplicateCompetition(ports: { competitions: CompetitionAdminRepository }) {
  const create = createCompetition(ports);
  return {
    async execute(input: { slug: string; name: string }): Promise<string> {
      const source = await ports.competitions.find(input.slug);
      if (!source) throw new UseCaseError("COMPETITION_NOT_FOUND");
      const slug = await create.execute({
        name: input.name,
        scope: source.scope,
        venue: source.venue,
        city: source.city ?? "",
        countryCode: source.countryCode ?? "",
        startsOn: source.startsOn,
        endsOn: source.endsOn,
      });
      for (const e of source.eventList) {
        const added = await ports.competitions.addEvent(slug, {
          slug: eventSlug(slug, e.gender, e.discipline, e.round),
          discipline: e.discipline,
          gender: e.gender,
          round: e.round,
          startsAt: e.startsAt,
          lockAt: new Date(Date.parse(e.startsAt) - 5 * 60000).toISOString(),
        });
        denied(added);
      }
      for (const a of source.athletes) {
        denied(await ports.competitions.setAthlete(slug, a.athleteId, true));
      }
      return slug;
    },
  };
}
