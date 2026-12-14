import { describe, expect, it } from "vitest";

import { finalsWithoutChallenge, nextToEnter, placeToEnter } from "./admin-backlog";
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

describe("nextToEnter", () => {
  const saved = line("saved", "2026-08-11T20:00", "worlds");

  it("takes the event after the one just sent, in the order of « Saisir la soirée », every competition", () => {
    // #1303: by start time, whatever the competition, as the evening button counts them; an event
    // started before the one just sent is not « the next one ».
    const next = nextToEnter(
      [
        line("older", "2026-08-09T20:00", "worlds"),
        line("same-evening-earlier", "2026-08-11T19:00", "meeting"),
        line("same-evening-later", "2026-08-11T21:00", "worlds"),
        line("same-evening-other", "2026-08-11T20:30", "meeting"),
      ],
      saved,
    );
    expect(next?.id).toBe("same-evening-other");
  });

  it("then an event left earlier the same evening", () => {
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

describe("placeToEnter", () => {
  it("counts the event among the results left that evening, in the order of « Saisir la soirée »", () => {
    // #1303: « Épreuve 2 sur 3 à saisir », every competition of the evening, by start time.
    const backlog = [
      line("older", "2026-08-09T20:00", "worlds"),
      line("later", "2026-08-11T21:00", "worlds"),
      line("this", "2026-08-11T20:30", "meeting"),
      line("earlier", "2026-08-11T19:00", "worlds"),
    ];
    expect(placeToEnter(backlog, line("this", "2026-08-11T20:30", "meeting"))).toEqual({
      place: 2,
      of: 3,
    });
  });

  it("gives nothing for an event no longer waiting for its result", () => {
    const backlog = [line("other", "2026-08-11T21:00")];
    expect(placeToEnter(backlog, line("sent", "2026-08-11T20:00"))).toBeNull();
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
