import { DEFAULT_JOKER_VALUES } from "@/domain/joker-values";
import { DEFAULT_OUTFIT } from "@/domain/outfit";
import { describe, expect, it } from "vitest";

import { DEFAULT_RULES } from "@/domain/scoring";

import type { LeagueMember, LeagueRepository } from "./leagues";
import { getPhotoFinish, type PhotoFinishInput } from "./photo-finish";
import type { RankingLine, RankingRepository } from "./rankings";
import type { RevealedPrediction, RevealRepository } from "./reveal";

const outfit = { ...DEFAULT_OUTFIT, number: 7, color: "blue" } as const;
const earlier = "2026-12-20T17:00:00.000Z";
const last = "2026-12-20T19:30:00.000Z";
const lock = "2026-12-20T19:25:00.000Z";

const line = (userId: string, points: number, eventId = "e1"): RankingLine => ({
  userId,
  pseudo: userId.toUpperCase(),
  outfit,
  points,
  reasons: [],
  eventId,
  eventStartsAt: eventId === "e1" ? earlier : last,
  eventLockAt: eventId === "e1" ? earlier : lock,
});
const prediction = (userId: string, first: string, second: string, third: string) =>
  ({
    predictionId: `p-${userId}`,
    userId,
    pseudo: userId.toUpperCase(),
    outfit,
    podium: { first, second, third },
    reactions: [],
    score: null,
  }) satisfies RevealedPrediction;
/** The reveal as the database gives it: nothing before the lock. */
const createInMemoryRevealRepository = (
  events: Record<string, { locked: boolean; predictions: RevealedPrediction[] }>,
): RevealRepository => ({
  listForEvent: async (id) => {
    const event = events[id];
    return event?.locked
      ? { locked: true, predictions: event.predictions }
      : { locked: false, predictions: [] };
  },
});
const member = (userId: string): LeagueMember => ({ userId, pseudo: userId.toUpperCase(), outfit });
const leagues = (members: LeagueMember[] | null): LeagueRepository =>
  ({ members: async () => members }) as unknown as LeagueRepository;

const ranking = (lines: RankingLine[]): RankingRepository => ({
  competitionLines: async () => lines,
});

const input = (over: Partial<PhotoFinishInput> = {}): PhotoFinishInput => ({
  userId: "me",
  jokerValues: DEFAULT_JOKER_VALUES,
  event: {
    id: "e2",
    competitionSlug: "a",
    lockAt: lock,
    startsAt: last,
    settled: false,
  },
  eveningEventIds: ["e1", "e2"],
  leagues: [{ id: "l1", competitionSlugs: ["a"] }],
  rules: DEFAULT_RULES,
  bets: { odds: null, tolerance: null },
  french: new Set(),
  now: new Date("2026-12-20T19:40:00.000Z"),
  ...over,
});

const ports = (
  locked: boolean,
  members: LeagueMember[] | null = [member("me"), member("you")],
) => ({
  ranking: ranking([line("me", 2), line("you", 9)]),
  leagues: leagues(members),
  reveal: createInMemoryRevealRepository({
    e2: {
      locked,
      predictions: [prediction("me", "A", "B", "C"), prediction("you", "D", "E", "F")],
    },
  }),
});

describe("getPhotoFinish (#1839)", () => {
  it("compares me with the player just ahead on the points of the evening once the final is locked", async () => {
    const views = await getPhotoFinish(ports(true)).execute(input());
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      kind: "pending",
      leagueId: "l1",
      duel: { gap: 7, viewerLeads: false, viewer: { points: 2 }, target: { points: 9 } },
    });
  });

  it("compares the first with the second", async () => {
    const views = await getPhotoFinish(ports(true)).execute(input({ userId: "you" }));
    expect(views[0]).toMatchObject({ duel: { viewerLeads: true, target: { pseudo: "ME" } } });
  });

  it("shows nothing, and reads nothing of the podiums, before the lock", async () => {
    const reads: string[] = [];
    const reveal = {
      listForEvent: async (id: string) => {
        reads.push(id);
        return { locked: false, predictions: [] };
      },
    };
    const before = input({ now: new Date("2026-12-20T19:00:00.000Z") });
    expect(await getPhotoFinish({ ...ports(true), reveal }).execute(before)).toEqual([]);
    expect(reads).toEqual([]);
    // and when the database itself says it is not locked yet
    expect(await getPhotoFinish({ ...ports(false), reveal }).execute(input())).toEqual([]);
  });

  it("leaves out a league I am not a member of", async () => {
    expect(await getPhotoFinish(ports(true, null)).execute(input())).toEqual([]);
  });

  it("leaves out a league where I have no podium on the final", async () => {
    const without = {
      ...ports(true),
      reveal: createInMemoryRevealRepository({
        e2: { locked: true, predictions: [prediction("you", "D", "E", "F")] },
      }),
    };
    expect(await getPhotoFinish(without).execute(input())).toEqual([]);
  });

  it("shows the real result, not a scenario, once the final is settled", async () => {
    const settled = {
      ...ports(true),
      ranking: ranking([line("me", 2), line("you", 9), line("me", 12, "e2"), line("you", 1, "e2")]),
    };
    const views = await getPhotoFinish(settled).execute(
      input({ event: { ...input().event, settled: true } }),
    );
    expect(views[0]).toMatchObject({
      kind: "settled",
      viewer: { points: 14 },
      target: { points: 10 },
      viewerLeads: true,
      viewerAhead: true,
    });
  });

  it("leaves the points of the final out of the evening while it is not settled", async () => {
    const provisional = {
      ...ports(true),
      ranking: ranking([line("me", 2), line("you", 9), line("me", 12, "e2")]),
    };
    const views = await getPhotoFinish(provisional).execute(input());
    expect(views[0]).toMatchObject({ duel: { viewer: { points: 2 } } });
  });
});
