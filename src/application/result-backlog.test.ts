import { describe, expect, it } from "vitest";

import { parisToUtc } from "@/domain/competition";

import {
  listResultBacklog,
  nextResultToEnter,
  type BacklogEvent,
  type ResultBacklogReader,
} from "./result-backlog";

const NOW = new Date(parisToUtc("2026-08-12T12:00"));

function event(id: string, paris: string, competitionSlug: string): BacklogEvent {
  const at = parisToUtc(paris);
  return {
    id,
    slug: id,
    discipline: "100 m",
    gender: "F",
    startsAt: at,
    lockAt: at,
    isFeatured: false,
    status: "upcoming",
    round: "final",
    competitionSlug,
    competitionName: `Meeting ${competitionSlug}`,
  };
}

// Application tests do not import the infra layer: a few lines of fake are enough here.
const reader = (events: BacklogEvent[]): Pick<ResultBacklogReader, "listWithoutResult"> => ({
  async listWithoutResult() {
    return events;
  },
});

describe("results left to enter", () => {
  it("groups the events of every competition by evening, the oldest first", async () => {
    // given a meeting over with a result left, and a championship going on
    const backlog = reader([
      event("champs-2", "2026-08-11T21:30", "champs"),
      event("meeting-1", "2026-08-02T20:00", "meeting"),
      event("champs-1", "2026-08-11T20:00", "champs"),
    ]);
    // when the admin opens the results page
    const evenings = await listResultBacklog({ backlog }).execute({ now: NOW });
    // then the meeting comes first, then the championship evening in start order
    expect(evenings.map((e) => [e.day, e.events.map((x) => x.id)])).toEqual([
      ["2026-08-02", ["meeting-1"]],
      ["2026-08-11", ["champs-1", "champs-2"]],
    ]);
    expect(evenings[0]!.events[0]!.competitionName).toBe("Meeting meeting");
  });

  it("chains to the next event of the same evening once a sheet is saved", async () => {
    // given the admin just saved the first final of the evening
    const saved = event("champs-1", "2026-08-11T20:00", "champs");
    const backlog = reader([
      event("meeting-1", "2026-08-02T20:00", "meeting"),
      saved,
      event("champs-2", "2026-08-11T21:30", "champs"),
    ]);
    // when the next one is asked for
    const next = await nextResultToEnter({ backlog }).execute({ now: NOW, saved });
    // then it is the next final of that evening, not the older meeting
    expect(next?.slug).toBe("champs-2");
  });

  it("gives nothing once everything is entered", async () => {
    const saved = event("champs-1", "2026-08-11T20:00", "champs");
    expect(
      await nextResultToEnter({ backlog: reader([]) }).execute({ now: NOW, saved }),
    ).toBeNull();
  });
});
