import { describe, expect, it } from "vitest";

import {
  addCompetitionEvent,
  addCompetitionEvents,
  createCompetition,
  duplicateCompetition,
  publishCompetition,
  setCompetitionAthlete,
  type CompetitionAdminRepository,
} from "./create-competition";
import { UseCaseError } from "./errors";
import { getCompetitionFile, listCompetitions } from "./list-competitions";

function repository(isAdmin = true) {
  const calls: unknown[][] = [];
  const competitions: CompetitionAdminRepository = {
    setFeatured: async () => "saved",
    list: async () => [
      {
        slug: "later",
        name: "Later",
        scope: "france",
        venue: "outdoor",
        level: null,
        city: null,
        countryCode: null,
        startsOn: "2027-07-01",
        endsOn: "2027-07-02",
        events: 0,
        finals: 0,
        entered: 0,
        withResults: 0,
        featured: false,
        finalEvents: [],
        firstLockAt: null,
        draft: false,
      },
      {
        slug: "past",
        name: "Past",
        scope: "international",
        venue: "outdoor",
        level: null,
        city: null,
        countryCode: null,
        startsOn: "2026-09-12",
        endsOn: "2026-09-13",
        events: 28,
        finals: 28,
        entered: 90,
        withResults: 0,
        featured: false,
        finalEvents: [],
        firstLockAt: null,
        draft: false,
      },
      {
        slug: "soon",
        name: "Soon",
        scope: "france",
        venue: "outdoor",
        level: null,
        city: null,
        countryCode: null,
        startsOn: "2027-06-25",
        endsOn: "2027-06-27",
        events: 2,
        finals: 2,
        entered: 8,
        withResults: 0,
        featured: false,
        finalEvents: [],
        firstLockAt: null,
        draft: false,
      },
    ],
    find: async (slug) =>
      slug === "soon"
        ? {
            slug,
            name: "Soon",
            scope: "france",
            venue: "outdoor",
            level: null,
            city: null,
            countryCode: null,
            startsOn: "2027-06-25",
            endsOn: "2027-06-27",
            events: 2,
            finals: 2,
            entered: 2,
            withResults: 0,
            featured: false,
            finalEvents: [],
            firstLockAt: null,
            draft: true,
            eventList: [
              {
                slug: "b",
                discipline: "200 m",
                gender: "F",
                round: "final",
                startsAt: "2027-06-26T18:00:00.000Z",
                entries: 0,
                finished: false,
                cancelled: false,
                entrants: [],
              },
              {
                slug: "a",
                discipline: "100 m",
                gender: "F",
                round: "final",
                startsAt: "2027-06-25T18:00:00.000Z",
                entries: 0,
                finished: false,
                cancelled: false,
                entrants: [],
              },
            ],
            athletes: [
              { athleteId: "2", slug: "z", name: "Zoé", countryCode: "FRA", gender: "F" },
              { athleteId: "1", slug: "a", name: "Anna", countryCode: "FRA", gender: "F" },
            ],
          }
        : null,
    create: async (c) => {
      calls.push(["create", c]);
      return isAdmin ? c.slug : "not_admin";
    },
    addEvent: async (competition, event) => {
      calls.push(["addEvent", competition, event]);
      return isAdmin ? (competition === "soon" ? event.slug : "unknown") : "not_admin";
    },
    setAthlete: async (competition, athleteId, entered) => {
      calls.push(["setAthlete", competition, athleteId, entered]);
      if (!isAdmin) return "not_admin";
      return athleteId === "busy" ? "in_use" : "saved";
    },
    publish: async (slug) => {
      calls.push(["publish", slug]);
      if (!isAdmin) return "not_admin";
      return slug === "soon" ? "published" : "unknown";
    },
  };
  return { competitions, calls };
}

describe("competitions in the back-office", () => {
  it("lists the coming competitions by start date, then the finished ones", async () => {
    const { coming, past } = await listCompetitions(repository()).execute({ today: "2027-01-10" });

    expect(coming.map((c) => c.slug)).toEqual(["soon", "later"]);
    expect(past.map((c) => c.slug)).toEqual(["past"]);
  });

  it("shows a competition's events in running order and its athletes by name", async () => {
    const file = await getCompetitionFile(repository()).execute({ slug: "soon" });

    expect(file.eventList.map((e) => e.slug)).toEqual(["a", "b"]);
    expect(file.athletes.map((a) => a.name)).toEqual(["Anna", "Zoé"]);
    await expect(getCompetitionFile(repository()).execute({ slug: "nope" })).rejects.toEqual(
      new UseCaseError("COMPETITION_NOT_FOUND"),
    );
  });

  it("creates a French competition with a slug from its name and year", async () => {
    const { competitions, calls } = repository();

    const slug = await createCompetition({ competitions }).execute({
      name: "Championnats de France Élite",
      scope: "france",
      city: " Ville ",
      countryCode: "fra",
      startsOn: "2027-06-25",
      endsOn: "2027-06-27",
    });

    expect(slug).toBe("championnats-de-france-elite-2027");
    expect(calls[0]).toEqual([
      "create",
      {
        slug: "championnats-de-france-elite-2027",
        name: "Championnats de France Élite",
        scope: "france",
        venue: "outdoor",
        city: "Ville",
        countryCode: "FRA",
        startsOn: "2027-06-25",
        endsOn: "2027-06-27",
      },
    ]);
  });

  it("creates an indoor competition when the admin chooses « En salle »", async () => {
    const { competitions, calls } = repository();

    await createCompetition({ competitions }).execute({
      name: "Championnats d'Europe en salle",
      scope: "international",
      venue: "indoor",
      city: "",
      countryCode: "",
      startsOn: "2027-03-05",
      endsOn: "2027-03-07",
    });

    expect(calls[0]).toEqual(["create", expect.objectContaining({ venue: "indoor" })]);
  });

  it("refuses an unknown venue with COMPETITION_INVALID", async () => {
    await expect(
      createCompetition(repository()).execute({
        name: "X",
        scope: "france",
        venue: "beach",
        city: "",
        countryCode: "",
        startsOn: "2027-06-25",
        endsOn: "2027-06-27",
      }),
    ).rejects.toEqual(new UseCaseError("COMPETITION_INVALID"));
  });

  it("refuses reversed dates and a player", async () => {
    const input = {
      name: "X",
      scope: "france",
      city: "",
      countryCode: "",
      startsOn: "2027-06-25",
      endsOn: "2027-06-27",
    };

    await expect(
      createCompetition(repository()).execute({ ...input, endsOn: "2027-06-20" }),
    ).rejects.toEqual(new UseCaseError("COMPETITION_INVALID"));
    await expect(createCompetition(repository(false)).execute(input)).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });

  it("adds a final at 20:35 Paris time, locked 5 minutes before", async () => {
    const { competitions, calls } = repository();

    await addCompetitionEvent({ competitions }).execute({
      competition: "soon",
      discipline: "100 m",
      gender: "F",
      round: "final",
      localStart: "2027-06-25T20:35",
      lockMinutes: 5,
    });

    expect(calls[0]).toEqual([
      "addEvent",
      "soon",
      {
        slug: "soon-f-100-m",
        discipline: "100 m",
        gender: "F",
        round: "final",
        startsAt: "2027-06-25T18:35:00.000Z",
        lockAt: "2027-06-25T18:30:00.000Z",
      },
    ]);
  });

  it("refuses an event without a time, and an unknown competition", async () => {
    const event = {
      competition: "soon",
      discipline: "100 m",
      gender: "F",
      round: "final",
      localStart: "",
      lockMinutes: 5,
    };

    await expect(addCompetitionEvent(repository()).execute(event)).rejects.toEqual(
      new UseCaseError("EVENT_INVALID"),
    );
    await expect(
      addCompetitionEvent(repository()).execute({
        ...event,
        competition: "nope",
        localStart: "2027-06-25T20:35",
      }),
    ).rejects.toEqual(new UseCaseError("COMPETITION_NOT_FOUND"));
  });

  it("adds every event of a timetable with the same lock, or none when one line is invalid", async () => {
    const { competitions, calls } = repository();
    const events = [
      { discipline: "100 m", gender: "F", round: "final", localStart: "2027-06-25T20:35" },
      { discipline: "Javelot", gender: "M", round: "series", localStart: "2027-06-25T10:00" },
    ];

    await expect(
      addCompetitionEvents({ competitions }).execute({
        competition: "soon",
        events,
        lockMinutes: 5,
      }),
    ).resolves.toBe(2);
    expect(calls).toHaveLength(2);

    const other = repository();
    await expect(
      addCompetitionEvents(other).execute({
        competition: "soon",
        events: [...events, { ...events[0]!, localStart: "" }],
        lockMinutes: 5,
      }),
    ).rejects.toEqual(new UseCaseError("EVENT_INVALID"));
    expect(other.calls).toHaveLength(0);
  });

  it("enters an athlete, and refuses to withdraw one already on a start list", async () => {
    const { competitions, calls } = repository();

    await setCompetitionAthlete({ competitions }).execute({
      competition: "soon",
      athleteId: "1",
      entered: true,
    });
    await expect(
      setCompetitionAthlete({ competitions }).execute({
        competition: "soon",
        athleteId: "busy",
        entered: false,
      }),
    ).rejects.toEqual(new UseCaseError("ATHLETE_ON_START_LIST"));
    expect(calls[0]).toEqual(["setAthlete", "soon", "1", true]);
  });

  it("publishes a draft competition, for an admin only", async () => {
    const { competitions, calls } = repository();

    await publishCompetition({ competitions }).execute({ slug: "soon" });
    expect(calls).toEqual([["publish", "soon"]]);
    await expect(publishCompetition({ competitions }).execute({ slug: "nope" })).rejects.toEqual(
      new UseCaseError("COMPETITION_NOT_FOUND"),
    );
    await expect(publishCompetition(repository(false)).execute({ slug: "soon" })).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });

  it("duplicates a competition as a new draft with its events and entered athletes", async () => {
    const { competitions, calls } = repository();

    const slug = await duplicateCompetition({ competitions }).execute({
      slug: "soon",
      name: "Soon (copie)",
    });

    expect(slug).toBe("soon-copie-2027");
    expect(calls.filter((c) => c[0] === "create")).toHaveLength(1);
    expect(calls[0]).toEqual([
      "create",
      expect.objectContaining({
        name: "Soon (copie)",
        startsOn: "2027-06-25",
        endsOn: "2027-06-27",
      }),
    ]);
    const events = calls.filter((c) => c[0] === "addEvent");
    expect(events.map((c) => (c[2] as { discipline: string }).discipline)).toEqual([
      "200 m",
      "100 m",
    ]);
    expect(events[0]?.[1]).toBe(slug);
    expect(calls.filter((c) => c[0] === "setAthlete").map((c) => c.slice(1))).toEqual([
      [slug, "2", true],
      [slug, "1", true],
    ]);
  });

  it("refuses to duplicate an unknown competition, or as a non-admin", async () => {
    await expect(
      duplicateCompetition(repository()).execute({ slug: "nope", name: "X" }),
    ).rejects.toEqual(new UseCaseError("COMPETITION_NOT_FOUND"));
    await expect(
      duplicateCompetition(repository(false)).execute({ slug: "soon", name: "X" }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});
