import { describe, expect, it } from "vitest";

import { parisToUtc } from "@/domain/competition";
import { DEFAULT_CUTOVER } from "@/domain/season";
import type { Round } from "@/domain/rounds";

import { getAdminAgenda, type AdminAgendaPorts } from "./admin-agenda";
import type { OpenRecordGap, WikidataReview } from "./edit-athlete";
import type { ChallengeSummary } from "./frenchtrack";
import type { BacklogEvent, UpcomingEvent } from "./result-backlog";

const NOW = new Date(parisToUtc("2026-08-10T18:00"));

function event(
  slug: string,
  paris: string,
  competitionSlug: string,
  round: Round = "final",
  previousRounds: UpcomingEvent["previousRounds"] = [],
): UpcomingEvent {
  const at = parisToUtc(paris);
  return {
    id: `id-${slug}`,
    slug,
    discipline: "100 m",
    gender: "F",
    startsAt: at,
    lockAt: at,
    isFeatured: false,
    status: "upcoming",
    round,
    competitionSlug,
    competitionName: competitionSlug,
    previousRounds,
  };
}

const challenge = (slug: string): ChallengeSummary => ({
  eventId: `id-${slug}`,
  slug,
  discipline: "100 m",
  gender: "F",
  startsAt: NOW.toISOString(),
  lockAt: NOW.toISOString(),
  points: null,
  mine: null,
  scoredAt: null,
  scores: [],
});

type World = {
  upcoming?: UpcomingEvent[];
  locked?: BacklogEvent[];
  startLists?: string[];
  odds?: string[];
  challenged?: string[];
  toLink?: number;
  /** The athletes (slugs) with a record gap to settle. */
  gaps?: string[];
  clubs?: number;
  reportedLeagues?: number;
};

/** In-memory fakes: everything nobody mentions is empty. */
function ports(world: World = {}): AdminAgendaPorts {
  const ids = (slugs: string[] = []) => slugs.map((s) => `id-${s}`);
  return {
    backlog: {
      listWithoutResult: async () => world.locked ?? [],
      listLockingBetween: async (from, to) =>
        (world.upcoming ?? []).filter(
          (e) => Date.parse(e.lockAt) > from.getTime() && Date.parse(e.lockAt) <= to.getTime(),
        ),
    },
    readiness: {
      readinessOf: async (eventIds) => ({
        withStartList: ids(world.startLists).filter((id) => eventIds.includes(id)),
        withOdds: ids(world.odds).filter((id) => eventIds.includes(id)),
      }),
    },
    frenchTrack: { challenges: async () => (world.challenged ?? []).map(challenge) },
    athletes: {
      listToReview: async () =>
        Array.from({ length: world.toLink ?? 0 }, () => ({}) as WikidataReview),
      openRecordGaps: async () =>
        (world.gaps ?? []).map((slug) => ({ slug, name: slug }) as OpenRecordGap),
    },
    clubs: {
      list: async () =>
        Array.from({ length: world.clubs ?? 0 }, (_, i) => ({
          id: `c${i}`,
          name: `Club ${i}`,
          city: "Fictiville",
          department: "92",
          source: "player" as const,
          validated: false,
          playerCount: 1,
          createdAt: "2026-08-01T10:00:00.000Z",
        })),
      save: async () => "unknown",
      validate: async () => "unknown",
      remove: async () => "unknown",
      merge: async () => "unknown",
      merges: async () => [],
      undo: async () => "unknown",
    },
    moderation: {
      list: async () =>
        Array.from({ length: world.reportedLeagues ?? 0 }, (_, i) => ({
          id: `l${i}`,
          name: `Ligue ${i}`,
          isPublic: true,
          owner: "Patronne",
          createdAt: "2026-08-01T10:00:00.000Z",
          memberCount: 3,
          reportCount: 1,
          competitions: [],
        })),
      counting: async () => "unknown",
      dismissReports: async () => "unknown",
      removeMember: async () => "unknown",
      rename: async () => "unknown",
      remove: async () => "unknown",
    },
    feedReports: { reports: async () => [] },
    suggestions: { listAll: async () => [] },
  };
}

const run = (p: AdminAgendaPorts) =>
  getAdminAgenda(p).execute({ now: NOW, cutover: DEFAULT_CUTOVER });

describe("admin agenda", () => {
  it("lists the locks of the next 48 hours of two overlapping competitions, tonight then tomorrow", async () => {
    // given two competitions running on the same evenings, and an event beyond 48 hours
    const p = ports({
      upcoming: [
        event("meeting-200m", "2026-08-11T20:00", "meeting"),
        event("euro-60m", "2026-08-10T20:00", "euro"),
        event("meeting-400m", "2026-08-10T21:30", "meeting"),
        event("euro-far", "2026-08-12T19:00", "euro"),
      ],
      startLists: ["euro-60m", "meeting-400m", "meeting-200m"],
      odds: ["euro-60m", "meeting-400m", "meeting-200m"],
      challenged: ["euro-60m", "meeting-400m", "meeting-200m"],
    });

    // when the admin opens the dashboard
    const agenda = await run(p);

    // then both competitions show, grouped by evening, in lock order
    expect(agenda.next48h?.map((d) => [d.when, d.entries.map((e) => e.event.slug)])).toEqual([
      ["tonight", ["euro-60m", "meeting-400m"]],
      ["tomorrow", ["meeting-200m"]],
    ]);
    expect(agenda.todo).toEqual([]);
  });

  it("flags an event without odds two hours before its lock as urgent, with odds to set", async () => {
    // given the 60 m locking in 2 hours with its start list but no odds
    const p = ports({
      upcoming: [event("euro-60m", "2026-08-10T20:00", "euro")],
      startLists: ["euro-60m"],
    });

    // when the admin opens the dashboard
    const agenda = await run(p);

    // then the event says what is missing, and the to-do list puts the odds first, in red
    const entry = agenda.next48h![0]!.entries[0]!;
    expect(entry).toMatchObject({
      urgent: true,
      startList: true,
      odds: false,
      frenchTrack: false,
      action: { kind: "odds", slug: "euro-60m" },
    });
    expect(agenda.todo.map((l) => [l.kind, l.level, l.count, l.target])).toEqual([
      ["odds", "urgent", 1, "euro-60m"],
      ["challenges", "todo", 1, "euro-60m"],
    ]);
  });

  it("asks to qualify the next round once every heat is entered and the final has no start list", async () => {
    // given a final tomorrow whose heats are both finished, and a heat with nothing to predict
    const p = ports({
      upcoming: [
        event("final-100m", "2026-08-11T20:00", "euro", "final", [
          { slug: "heat-1", status: "finished" },
          { slug: "heat-2", status: "finished" },
        ]),
        event("heat-200m", "2026-08-11T18:00", "euro", "series"),
      ],
      startLists: ["heat-200m"],
    });

    // when the admin opens the dashboard
    const agenda = await run(p);

    // then the final asks to promote from its first heat; the heat has no odds nor challenge to set
    const [heat, final] = agenda.next48h![0]!.entries;
    expect(heat).toMatchObject({ odds: null, frenchTrack: null, action: null });
    expect(final).toMatchObject({
      startList: false,
      action: { kind: "promote", slug: "heat-1" },
    });
    expect(agenda.todo.map((l) => [l.kind, l.level, l.count, l.target])).toEqual([
      ["odds", "todo", 1, "final-100m"],
      ["nextRound", "todo", 1, "heat-1"],
    ]);
  });

  it("reads what is ready once, for the events of the window only, whatever their competitions", async () => {
    // given three competitions locking events in the next 48 hours
    const reads: string[][] = [];
    const p = ports({
      upcoming: [
        event("euro-100m", "2026-08-10T20:00", "euro"),
        event("meeting-200m", "2026-08-11T20:00", "meeting"),
        event("cup-400m", "2026-08-11T21:00", "cup"),
      ],
    });
    p.readiness = {
      readinessOf: async (eventIds) => {
        reads.push(eventIds);
        return { withStartList: [], withOdds: [] };
      },
    };

    // when the admin opens the dashboard
    await run(p);

    // then a single read covers the three events
    expect(reads.map((ids) => [...ids].sort())).toEqual([
      ["id-cup-400m", "id-euro-100m", "id-meeting-200m"],
    ]);
  });

  it("reads FrenchTrack's challenges from the athletics season, not the calendar year", async () => {
    // given a final in November, after the 1 October cutover, already a challenge of 2027
    const now = new Date(parisToUtc("2026-11-20T12:00"));
    const years: number[] = [];
    const p = ports({ upcoming: [event("indoor-60m", "2026-11-20T20:00", "indoor")] });
    p.readiness = {
      readinessOf: async () => ({ withStartList: ["id-indoor-60m"], withOdds: ["id-indoor-60m"] }),
    };
    p.frenchTrack = {
      challenges: async (year) => {
        years.push(year);
        return year === 2027 ? [challenge("indoor-60m")] : [];
      },
    };

    // when the admin opens the dashboard
    const agenda = await getAdminAgenda(p).execute({ now, cutover: DEFAULT_CUTOVER });

    // then the 2027 season is read and the final is ready
    expect(years).toEqual([2027]);
    expect(agenda.next48h![0]!.entries[0]).toMatchObject({ frenchTrack: true, action: null });
  });

  it("sorts every waiting task by urgency, results of every competition first", async () => {
    // given results left in two competitions, a club, an athlete and a reported league
    const p = ports({
      locked: [
        event("old-meeting", "2026-08-01T20:00", "meeting"),
        event("euro-yesterday", "2026-08-09T20:00", "euro"),
      ],
      clubs: 1,
      toLink: 2,
      reportedLeagues: 1,
    });

    // when the admin opens the dashboard
    const agenda = await run(p);

    // then
    expect(agenda.todo.map((l) => [l.kind, l.level, l.count])).toEqual([
      ["results", "urgent", 2],
      ["reports", "info", 1],
      ["athletes", "info", 2],
      ["clubs", "info", 1],
    ]);
    expect(agenda.next48h).toEqual([]);
    expect(agenda.partial).toBe(false);
  });

  it("has nothing to do when everything is up to date", async () => {
    // given no lock coming and nothing waiting
    // when the admin opens the dashboard
    const agenda = await run(ports());

    // then
    expect(agenda).toEqual({ next48h: [], todo: [], partial: false });
  });

  it("leaves out the 48 hours when their read fails, and keeps the rest of the list", async () => {
    // given the upcoming locks cannot be read
    const p = ports({ clubs: 1 });
    p.backlog = {
      ...p.backlog,
      listLockingBetween: async () => {
        throw new Error("down");
      },
    };

    // when the admin opens the dashboard
    const agenda = await run(p);

    // then
    expect(agenda.next48h).toBeNull();
    expect(agenda.todo.map((l) => l.kind)).toEqual(["clubs"]);
    expect(agenda.partial).toBe(true);
  });

  it("lists the record gaps to settle and opens the first athlete's file (#1319)", async () => {
    // given two athletes whose manual record differs from what Wikidata read
    const p = ports({ gaps: ["zoe-fictive", "ada-fictive"] });

    // when the admin opens the dashboard
    const agenda = await run(p);

    // then
    expect(agenda.todo).toEqual([
      { kind: "recordGaps", level: "todo", count: 2, target: "ada-fictive" },
    ]);
    expect(agenda.partial).toBe(false);
  });

  it("counts the list as partial when the record gaps cannot be read", async () => {
    // given the gaps cannot be read
    const p = ports({ clubs: 1 });
    p.athletes = {
      ...p.athletes,
      openRecordGaps: async () => {
        throw new Error("down");
      },
    };

    // when the admin opens the dashboard
    const agenda = await run(p);

    // then
    expect(agenda.todo.map((l) => l.kind)).toEqual(["clubs"]);
    expect(agenda.partial).toBe(true);
  });
});
