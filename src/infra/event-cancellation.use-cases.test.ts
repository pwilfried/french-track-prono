import { describe, expect, it } from "vitest";

import { MANAGER_BONUSES, type ManagerBonus } from "@/domain/manager-rules";

import {
  createInMemoryEventCancellationRepository,
  type FakeCancellableEvent,
} from "./in-memory/event-cancellation-repository";

import {
  cancelCompetitionRest,
  cancelEvent,
  getCancellationEffects,
  getRestEffects,
  restoreEvent,
} from "@/application/cancel-event";
import { UseCaseError } from "@/application/errors";
import type {
  ManagerScoreLine,
  ManagerScoreRepository,
  ManagerScoringSheet,
} from "@/application/manager-scores";

/** A final of a Manager competition: the starter was lined up on it, the substitute has a mark. */
function world(options: { isAdmin?: boolean; lockAt?: string } = {}) {
  const event: FakeCancellableEvent = {
    id: "e1",
    slug: "perche",
    competitionSlug: "meeting",
    final: true,
    hasResult: false,
    effects: { players: 219, jokers: 34, teams: 5 },
    cancellation: null,
  };
  const sheet: ManagerScoringSheet = {
    competitionId: "c1",
    lockAt: options.lockAt ?? "2026-12-01T18:00:00.000Z",
    indoor: false,
    participants: [
      {
        leagueId: "l1",
        userId: "u1",
        bonuses: Object.fromEntries(MANAGER_BONUSES.map((b) => [b, 0])) as Record<
          ManagerBonus,
          number
        >,
        tablesDivisor: 10,
        lineup: {
          starters: [
            {
              athleteId: "starter",
              family: "sprint",
              discipline: "100 m",
              substituteId: "substitute",
              threshold: null,
            },
          ],
          bench: [{ athleteId: "substitute", family: "sprint", discipline: "100 m" }],
        },
      },
    ],
    performances: [
      {
        athleteId: "substitute",
        discipline: "100 m",
        sex: "M",
        unit: "time",
        round: "series",
        status: "ok",
        place: 2,
        mark: "10.50",
        records: [],
      },
    ],
  };
  const stored: ManagerScoreLine[][] = [];
  const scores: ManagerScoreRepository = {
    sheet: async () => sheet,
    replace: async (_id, lines) => {
      stored.push(lines);
      return "saved";
    },
    mine: async () => null,
    season: async () => [],
  };
  const ports = {
    cancellations: createInMemoryEventCancellationRepository([event], options.isAdmin ?? true),
    scores,
    now: () => new Date("2026-12-01T20:00:00.000Z"),
  };
  return { event, stored, ports };
}

const cancellation = {
  eventSlug: "perche",
  competitionSlug: "meeting",
  reason: "weather",
  note: "",
};
const codeOf = async (run: Promise<unknown>) =>
  run.then(
    () => "done",
    (error: unknown) => (error instanceof UseCaseError ? error.code : error),
  );

describe("cancelling a final that did not take place", () => {
  it("tells what the cancellation changes", async () => {
    const { ports } = world();
    expect(await getCancellationEffects(ports).execute({ eventId: "e1" })).toEqual({
      players: 219,
      jokers: 34,
      teams: 5,
    });
  });

  it("cancels it with its reason, and brings the Manager substitute in as for a forfeit (M18)", async () => {
    const { ports, event, stored } = world();
    await cancelEvent(ports).execute({ ...cancellation, reason: "other", note: " Piste inondée " });
    expect(event.cancellation).toEqual({ reason: "other", note: "Piste inondée" });
    expect(stored).toHaveLength(1);
    expect(stored[0]![0]!.athletes).toEqual([
      expect.objectContaining({
        athleteId: "substitute",
        substitution: expect.objectContaining({ starterId: "starter", reason: "forfeit" }),
      }),
    ]);
  });

  it("refuses a cancellation without a reason and stores nothing", async () => {
    const { ports, event, stored } = world();
    expect(await codeOf(cancelEvent(ports).execute({ ...cancellation, reason: "" }))).toBe(
      "CANCELLATION_INVALID",
    );
    expect(event.cancellation).toBeNull();
    expect(stored).toEqual([]);
  });

  it("refuses an event with a result, one already cancelled, an unknown one and a player", async () => {
    const withResult = world();
    withResult.event.hasResult = true;
    expect(await codeOf(cancelEvent(withResult.ports).execute(cancellation))).toBe(
      "CANCELLATION_HAS_RESULT",
    );
    const { ports } = world();
    await cancelEvent(ports).execute(cancellation);
    expect(await codeOf(cancelEvent(ports).execute(cancellation))).toBe("EVENT_CANCELLED");
    expect(
      await codeOf(cancelEvent(ports).execute({ ...cancellation, eventSlug: "nowhere" })),
    ).toBe("EVENT_NOT_FOUND");
    const player = world({ isAdmin: false });
    expect(await codeOf(cancelEvent(player.ports).execute(cancellation))).toBe("NOT_ADMIN");
  });

  it("cancels an event before the lock of the lineups, with no Manager score yet", async () => {
    const { ports, event, stored } = world({ lockAt: "2026-12-02T18:00:00.000Z" });
    await cancelEvent(ports).execute(cancellation);
    expect(event.cancellation).not.toBeNull();
    expect(stored).toEqual([]);
  });

  it("restores it and scores the Manager again", async () => {
    const { ports, event, stored } = world();
    await cancelEvent(ports).execute(cancellation);
    await restoreEvent(ports).execute(cancellation);
    expect(event.cancellation).toBeNull();
    expect(stored).toHaveLength(2);
  });
});

describe("cancelling the rest of a competition (#2383)", () => {
  const rest = { competitionSlug: "meeting", reason: "weather", note: "" };

  it("tells what it changes, cancels it, and scores the Manager once", async () => {
    const { ports, event, stored } = world();
    expect(await getRestEffects(ports).execute(rest)).toEqual({
      finals: 1,
      jokers: 34,
      unchanged: 0,
    });
    expect(await cancelCompetitionRest(ports).execute(rest)).toBe(1);
    expect(event.cancellation).toEqual({ reason: "weather", note: null });
    expect(stored).toHaveLength(1);
  });

  it("refuses a missing reason, an unknown competition, one with nothing left and a player", async () => {
    const { ports, event, stored } = world();
    const refusal = (input: object) =>
      codeOf(cancelCompetitionRest(ports).execute({ ...rest, ...input }));
    expect(await refusal({ reason: "" })).toBe("CANCELLATION_INVALID");
    expect(event.cancellation).toBeNull();
    expect(await refusal({ competitionSlug: "nowhere" })).toBe("COMPETITION_NOT_FOUND");
    event.hasResult = true;
    expect(await refusal({})).toBe("CANCELLATION_NOTHING_LEFT");
    expect(stored).toEqual([]);
    const player = world({ isAdmin: false });
    expect(await codeOf(cancelCompetitionRest(player.ports).execute(rest))).toBe("NOT_ADMIN");
    expect(await codeOf(getRestEffects(player.ports).execute(rest))).toBe("NOT_ADMIN");
  });
});
