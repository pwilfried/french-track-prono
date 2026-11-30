import { describe, expect, it } from "vitest";

import { byEvening, challengesToSet, finalsWithoutChallenge, nextToEnter } from "./admin-backlog";
import { parisToUtc } from "./competition";
import type { Round } from "./rounds";

type Line = {
  id: string;
  slug: string;
  startsAt: string;
  lockAt: string;
  round: Round;
  competitionSlug: string;
};

const line = (id: string, paris: string, competitionSlug = "meeting", round: Round = "final") => {
  const at = parisToUtc(paris);
  return { id, slug: id, startsAt: at, lockAt: at, round, competitionSlug } satisfies Line;
};

describe("byEvening", () => {
  it("groups events by evening, the oldest first, each in start order", () => {
    const evenings = byEvening([
      line("late", "2026-08-11T21:00"),
      line("old", "2026-08-10T20:00"),
      line("early", "2026-08-11T19:00"),
    ]);
    expect(evenings.map((e) => [e.day, e.events.map((x) => x.id)])).toEqual([
      ["2026-08-10", ["old"]],
      ["2026-08-11", ["early", "late"]],
    ]);
  });

  it("keeps a final run after midnight on the evening it belongs to", () => {
    const evenings = byEvening([
      line("night", "2026-08-11T01:30"),
      line("evening", "2026-08-10T22:00"),
      line("morning", "2026-08-11T06:00"),
    ]);
    expect(evenings.map((e) => [e.day, e.events.map((x) => x.id)])).toEqual([
      ["2026-08-10", ["evening", "night"]],
      ["2026-08-11", ["morning"]],
    ]);
  });

  it("gives no evening without events", () => {
    expect(byEvening([])).toEqual([]);
  });
});

describe("nextToEnter", () => {
  const saved = line("saved", "2026-08-11T20:00", "worlds");

  it("takes the next event of the same evening and competition first", () => {
    const next = nextToEnter(
      [
        line("older", "2026-08-09T20:00", "worlds"),
        line("same-evening-other", "2026-08-11T19:00", "meeting"),
        line("same-evening", "2026-08-11T21:00", "worlds"),
      ],
      saved,
    );
    expect(next?.id).toBe("same-evening");
  });

  it("then an event of the same evening in another competition", () => {
    const next = nextToEnter(
      [line("older", "2026-08-09T20:00", "worlds"), line("other", "2026-08-11T19:00", "meeting")],
      saved,
    );
    expect(next?.id).toBe("other");
  });

  it("then the oldest event left", () => {
    const next = nextToEnter(
      [line("newer", "2026-08-12T20:00", "worlds"), line("older", "2026-08-09T20:00", "meeting")],
      saved,
    );
    expect(next?.id).toBe("older");
  });

  it("never gives the event just saved, and nothing when all is entered", () => {
    expect(nextToEnter([saved], saved)).toBeNull();
    expect(nextToEnter([], saved)).toBeNull();
  });
});

describe("finalsWithoutChallenge", () => {
  it("keeps the finals FrenchTrack has not picked, rounds left out", () => {
    const events = [
      line("picked", "2026-08-11T20:00"),
      line("free", "2026-08-11T21:00"),
      line("series", "2026-08-11T18:00", "meeting", "series"),
    ];
    expect(finalsWithoutChallenge(events, new Set(["picked"])).map((e) => e.slug)).toEqual([
      "free",
    ]);
  });
});

describe("challengesToSet", () => {
  const now = new Date(parisToUtc("2026-08-11T12:00"));

  it("lists the open finals of the next evening with a start list and no FrenchTrack podium", () => {
    const events = [
      line("closed", "2026-08-11T10:00"),
      line("tonight-ready", "2026-08-11T21:00"),
      line("tonight-first", "2026-08-11T20:00"),
      line("tonight-picked", "2026-08-11T20:30"),
      line("tonight-no-list", "2026-08-11T22:00"),
      line("tonight-heat", "2026-08-11T19:00", "meeting", "series"),
      line("tomorrow", "2026-08-12T20:00"),
    ];
    const withStartList = new Set(events.map((e) => e.id).filter((id) => id !== "tonight-no-list"));
    expect(
      challengesToSet(events, withStartList, new Set(["tonight-picked"]), now).map((e) => e.slug),
    ).toEqual(["tonight-first", "tonight-ready"]);
  });

  it("is empty once no final is open", () => {
    expect(
      challengesToSet([line("closed", "2026-08-11T10:00")], new Set(["closed"]), new Set(), now),
    ).toEqual([]);
  });
});
