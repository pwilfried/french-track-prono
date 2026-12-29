import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import {
  chooseNextRound,
  deleteCompetition,
  deleteCompetitionEvent,
  editCompetition,
  editCompetitionEvent,
  type CompetitionEditRepository,
} from "./edit-competition";

type Outcome =
  "saved" | "not_admin" | "unknown" | "has_predictions" | "has_result" | "in_express" | "locked";

function repository(outcome: Outcome = "saved") {
  const calls: unknown[][] = [];
  const competitions: CompetitionEditRepository = {
    update: async (...args) => {
      calls.push(["update", ...args]);
      return outcome === "saved" || outcome === "not_admin" || outcome === "unknown"
        ? outcome
        : "saved";
    },
    remove: async (slug) => {
      calls.push(["remove", slug]);
      return outcome === "locked" ? "saved" : outcome;
    },
    updateEvent: async (...args) => {
      calls.push(["updateEvent", ...args]);
      return outcome;
    },
    removeEvent: async (slug) => {
      calls.push(["removeEvent", slug]);
      return outcome === "locked" ? "saved" : outcome;
    },
    nextRounds: async () => [],
    setNextRound: async (...args) => {
      calls.push(["setNextRound", ...args]);
      return outcome === "saved" || outcome === "not_admin" ? outcome : "unknown";
    },
    shiftEvents: async (...args) => {
      calls.push(["shiftEvents", ...args]);
      return outcome === "saved" || outcome === "not_admin" || outcome === "unknown"
        ? outcome
        : "saved";
    },
  };
  return { competitions, calls };
}

const fields = {
  name: " Meeting de Paris ",
  scope: "international",
  city: "Paris",
  countryCode: "fra",
  startsOn: "2027-06-10",
  endsOn: "2027-06-10",
};

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => (error instanceof UseCaseError ? error.code : error),
  );

describe("editCompetition", () => {
  it("lets the admin correct a competition's name, place and dates", async () => {
    const { competitions, calls } = repository();

    await editCompetition({ competitions }).execute({ slug: "meeting", ...fields });

    expect(calls).toEqual([
      [
        "update",
        "meeting",
        {
          name: "Meeting de Paris",
          scope: "international",
          venue: "outdoor",
          city: "Paris",
          countryCode: "FRA",
          startsOn: "2027-06-10",
          endsOn: "2027-06-10",
        },
      ],
    ]);
  });

  it("lets the admin move a competition indoors", async () => {
    const { competitions, calls } = repository();

    await editCompetition({ competitions }).execute({
      slug: "meeting",
      ...fields,
      venue: "indoor",
    });

    expect(calls[0]).toEqual(["update", "meeting", expect.objectContaining({ venue: "indoor" })]);
  });

  it("moves the events with the competition when the admin asks for it", async () => {
    // Given a competition starting on 10 June, moved to 17 June, events to move too
    const { competitions, calls } = repository();

    // When the admin saves the new dates
    await editCompetition({ competitions }).execute({
      slug: "meeting",
      ...fields,
      startsOn: "2027-06-17",
      endsOn: "2027-06-17",
      shiftEventsFrom: "2027-06-10",
    });

    // Then the competition is saved, then its events move a week later
    expect(calls.map((c) => c[0])).toEqual(["update", "shiftEvents"]);
    expect(calls[1]).toEqual(["shiftEvents", "meeting", 7]);
  });

  it("leaves the events where they are when the start date does not change or nobody asks", async () => {
    const same = repository();
    await editCompetition(same).execute({
      slug: "meeting",
      ...fields,
      shiftEventsFrom: fields.startsOn,
    });
    const unasked = repository();
    await editCompetition(unasked).execute({ slug: "meeting", ...fields, startsOn: "2027-06-08" });

    expect(same.calls.map((c) => c[0])).toEqual(["update"]);
    expect(unasked.calls.map((c) => c[0])).toEqual(["update"]);
  });

  it("refuses a previous date that is not one with COMPETITION_INVALID", async () => {
    expect(
      await codeOf(
        editCompetition(repository()).execute({ slug: "m", ...fields, shiftEventsFrom: "hier" }),
      ),
    ).toBe("COMPETITION_INVALID");
  });

  it("refuses dates the wrong way round with COMPETITION_INVALID, an unknown one with COMPETITION_NOT_FOUND", async () => {
    expect(
      await codeOf(
        editCompetition(repository()).execute({ slug: "m", ...fields, endsOn: "2027-06-01" }),
      ),
    ).toBe("COMPETITION_INVALID");
    expect(
      await codeOf(editCompetition(repository("unknown")).execute({ slug: "m", ...fields })),
    ).toBe("COMPETITION_NOT_FOUND");
  });
});

describe("deleteCompetition", () => {
  it("deletes a competition nobody predicted, and refuses one with predictions", async () => {
    const { competitions, calls } = repository();
    await deleteCompetition({ competitions }).execute({ slug: "meeting" });
    expect(calls).toEqual([["remove", "meeting"]]);

    expect(
      await codeOf(deleteCompetition(repository("has_predictions")).execute({ slug: "m" })),
    ).toBe("HAS_PREDICTIONS");
  });
});

describe("editCompetitionEvent", () => {
  it("moves an event to its new local time, locking predictions minutes before", async () => {
    const { competitions, calls } = repository();

    await editCompetitionEvent({ competitions }).execute({
      eventSlug: "meeting-f-100m",
      round: "final",
      localStart: "2027-06-10T20:35",
      lockMinutes: 5,
    });

    expect(calls).toEqual([
      [
        "updateEvent",
        "meeting-f-100m",
        {
          round: "final",
          startsAt: "2027-06-10T18:35:00.000Z",
          lockAt: "2027-06-10T18:30:00.000Z",
          reopen: false,
          reason: null,
        },
      ],
    ]);
  });

  it("reopens a locked event only when the admin asks for it", async () => {
    const { competitions, calls } = repository();

    await editCompetitionEvent({ competitions }).execute({
      eventSlug: "meeting-f-100m",
      round: "final",
      localStart: "2027-06-10T20:35",
      lockMinutes: 15,
      reopen: true,
      reason: "  Lock set too early ",
    });

    expect(calls).toEqual([
      [
        "updateEvent",
        "meeting-f-100m",
        {
          round: "final",
          startsAt: "2027-06-10T18:35:00.000Z",
          lockAt: "2027-06-10T18:20:00.000Z",
          reopen: true,
          reason: "Lock set too early",
        },
      ],
    ]);
  });

  it("refuses to reopen an event whose result is in with EVENT_HAS_RESULT", async () => {
    expect(
      await codeOf(
        editCompetitionEvent(repository("has_result")).execute({
          eventSlug: "e",
          round: "final",
          localStart: "2027-06-10T20:35",
          lockMinutes: 5,
          reopen: true,
        }),
      ),
    ).toBe("EVENT_HAS_RESULT");
  });

  it("refuses to change a locked event without « Corriger une erreur » and a reason with EVENT_LOCKED", async () => {
    expect(
      await codeOf(
        editCompetitionEvent(repository("locked")).execute({
          eventSlug: "e",
          round: "final",
          localStart: "2027-06-10T20:35",
          lockMinutes: 5,
        }),
      ),
    ).toBe("EVENT_LOCKED");
  });

  it.each([
    ["a round that does not exist", { round: "relay" }, "EVENT_INVALID"],
    ["a time that is not one", { localStart: "demain" }, "EVENT_INVALID"],
    ["a reason longer than 200 characters", { reason: "x".repeat(201) }, "EVENT_INVALID"],
  ])("refuses %s", async (_, change, code) => {
    const input = {
      eventSlug: "e",
      round: "final",
      localStart: "2027-06-10T20:35",
      lockMinutes: 5,
      ...change,
    };
    expect(await codeOf(editCompetitionEvent(repository()).execute(input))).toBe(code);
  });

  it("refuses to change the round of an event already predicted with HAS_PREDICTIONS", async () => {
    expect(
      await codeOf(
        editCompetitionEvent(repository("has_predictions")).execute({
          eventSlug: "e",
          round: "semi",
          localStart: "2027-06-10T20:35",
          lockMinutes: 5,
        }),
      ),
    ).toBe("HAS_PREDICTIONS");
  });
});

describe("deleteCompetitionEvent", () => {
  it("deletes an event nobody predicted; an unknown one gives EVENT_NOT_FOUND", async () => {
    const { competitions, calls } = repository();
    await deleteCompetitionEvent({ competitions }).execute({ eventSlug: "e" });
    expect(calls).toEqual([["removeEvent", "e"]]);
    expect(
      await codeOf(deleteCompetitionEvent(repository("unknown")).execute({ eventSlug: "e" })),
    ).toBe("EVENT_NOT_FOUND");
    expect(
      await codeOf(deleteCompetitionEvent(repository("not_admin")).execute({ eventSlug: "e" })),
    ).toBe("NOT_ADMIN");
  });

  it("refuses an event of a published Manager express evening with EVENT_IN_EXPRESS", async () => {
    expect(
      await codeOf(deleteCompetitionEvent(repository("in_express")).execute({ eventSlug: "e" })),
    ).toBe("EVENT_IN_EXPRESS");
  });
});

describe("chooseNextRound", () => {
  const input = { eventSlug: "heat", next: "semi-2" };

  it("links the round to the one the admin chose", async () => {
    const { competitions, calls } = repository();
    await chooseNextRound({ competitions }).execute(input);
    expect(calls).toEqual([["setNextRound", "heat", "semi-2"]]);
  });

  it("refuses a player, and a round that cannot come next", async () => {
    await expect(
      chooseNextRound({ competitions: repository("not_admin").competitions }).execute(input),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
    await expect(
      chooseNextRound({ competitions: repository("unknown").competitions }).execute(input),
    ).rejects.toEqual(new UseCaseError("EVENT_NOT_FOUND"));
  });
});
