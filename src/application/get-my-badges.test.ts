import { describe, expect, it } from "vitest";

import type { StoredLevels } from "@/domain/badges";
import type { ScoreReason } from "@/domain/scoring";

import { getMyBadges, markBadgesSeen, type BadgeLevelRepository } from "./get-my-badges";
import type { MySeasonData, MySeasonReader } from "./my-season-data";

// Two finals the same evening: predicting both makes a full day (Fidèle). The winner found on e1
// is French, the one on e2 is not (the season reader tells which, #1853).
const startsAt = { e1: "2026-11-23T19:00:00Z", e2: "2026-11-23T20:00:00Z" };
const line = (eventId: "e1" | "e2", reasons: ScoreReason[]) => ({
  eventId,
  eventStartsAt: startsAt[eventId],
  points: 3,
  reasons,
  discipline: "100 m",
  gender: "F" as const,
  family: "sprint" as const,
});
const winner = [{ kind: "exact", slot: 1 }] as ScoreReason[];

/** The season the reader answers: my lines, my predictions, the French winners among them. */
function season(given: Partial<MySeasonData> = {}): MySeasonReader {
  const lines = given.lines ?? [];
  return {
    read: async () => ({
      rank: lines.length ? 1 : null,
      players: lines.length ? 1 : 0,
      points: lines.reduce((sum, l) => sum + l.points, 0),
      lines,
      computedEvents: lines.map((l) => ({
        eventId: l.eventId,
        startsAt: l.eventStartsAt,
        points: l.points,
      })),
      finals: [
        { eventId: "e1", startsAt: startsAt.e1, competitionSlug: "c" },
        { eventId: "e2", startsAt: startsAt.e2, competitionSlug: "c" },
      ],
      predictedEventIds: [],
      frenchWinnerEventIds: [],
      ...given,
    }),
  };
}

// Application tests do not import the infra layer: a few lines of fake are enough here.
function levels(start: StoredLevels = {}) {
  let stored = { ...start };
  const raised: unknown[] = [];
  const told: string[] = [];
  const repository: BadgeLevelRepository = {
    levels: async () => ({ ...stored }),
    async raise(_, list) {
      raised.push(list);
      stored = { ...stored, ...Object.fromEntries(list.map((l) => [l.badge, l.level])) };
    },
    async publishMoments(moments) {
      const fresh = moments.filter((m) => !told.includes(m.key));
      told.push(...fresh.map((m) => m.key));
      return fresh.length;
    },
  };
  return { repository, raised, told, stored: () => stored };
}

const levelOf = (progress: { badge: string; level: string | null }[], badge: string) =>
  progress.find((p) => p.badge === badge)?.level;
const earned = (progress: { badge: string; level: string | null }[]) =>
  progress.filter((p) => p.level !== null).map((p) => p.badge);

describe("getMyBadges", () => {
  it("gives Bleus for a French winner found and Fidèle for a fully predicted day", async () => {
    const { progress } = await getMyBadges({
      season: season({
        lines: [line("e1", winner)],
        predictedEventIds: ["e1", "e2"],
        frenchWinnerEventIds: ["e1"],
      }),
      levels: levels().repository,
    }).execute({ userId: "me", competitionSlugs: ["c"] });

    expect(earned(progress)).toEqual(["bleus", "fidele"]);
  });

  it("gives no Bleus when the winner found is not French", async () => {
    const { progress } = await getMyBadges({
      season: season({ lines: [line("e2", winner)], predictedEventIds: ["e2"] }),
      levels: levels().repository,
    }).execute({ userId: "me", competitionSlugs: ["c"] });

    expect(earned(progress)).toEqual([]);
    expect(progress.find((b) => b.badge === "chasseur")).toEqual({
      badge: "chasseur",
      level: null,
      current: 1,
      target: 3,
    });
  });

  it("adds up the season's points of a family over every competition", async () => {
    // 3 sprint points on a final of each of the 2 competitions of the season: 6 sprint points.
    const { progress } = await getMyBadges({
      season: season({ lines: [line("e1", []), line("e2", [])] }),
      levels: levels().repository,
    }).execute({ userId: "me", competitionSlugs: ["c1", "c2"] });

    expect(progress.find((b) => b.badge === "foudre")).toMatchObject({ current: 6, target: 50 });
  });

  it("names a new level to celebrate, and celebrates it only once it has been seen", async () => {
    const store = levels({ fidele: "bronze" });
    const ports = {
      season: season({
        lines: [line("e1", winner)],
        predictedEventIds: ["e1", "e2"],
        frenchWinnerEventIds: ["e1"],
      }),
      levels: store.repository,
    };
    const input = { userId: "me", competitionSlugs: ["c"] };

    // Given a French winner found and Fidèle already shown in bronze,
    // when the profile is read, then Bleus bronze is the one to celebrate, and nothing is stored.
    expect((await getMyBadges(ports).execute(input)).raised).toEqual([
      { badge: "bleus", level: "bronze" },
    ]);
    expect(store.raised).toEqual([]);

    // When the player has seen it, then it is stored and not celebrated again.
    await markBadgesSeen(ports).execute(input);
    expect(store.stored()).toEqual({ fidele: "bronze", bleus: "bronze" });
    expect((await getMyBadges(ports).execute(input)).raised).toEqual([]);
  });

  it("tells a level in the feeds of the player's leagues once seen, and only once", async () => {
    // Given a French winner found, nothing told yet,
    const store = levels();
    const ports = {
      season: season({
        lines: [line("e1", winner)],
        predictedEventIds: ["e1"],
        frenchWinnerEventIds: ["e1"],
      }),
      levels: store.repository,
    };
    const input = { userId: "me", competitionSlugs: ["c"] };

    // when the profile is read, then nothing is told;
    await getMyBadges(ports).execute(input);
    expect(store.told).toEqual([]);

    // when the player has seen the celebration, then each new level is told, then never again.
    await markBadgesSeen(ports).execute(input);
    const told = [...store.told];
    expect(told).toContain("badge:me:bleus:bronze");
    await markBadgesSeen(ports).execute(input);
    expect(store.told).toEqual(told);
  });

  it("keeps a level won before, even when the season does not count it yet", async () => {
    const { progress, raised } = await getMyBadges({
      season: season(),
      levels: levels({ chasseur: "silver" }).repository,
    }).execute({ userId: "me", competitionSlugs: ["c"] });

    expect(levelOf(progress, "chasseur")).toBe("silver");
    expect(raised).toEqual([]);
  });

  it("reads the season once, whatever the number of competitions", async () => {
    // given a season of twelve competitions
    let reads = 0;
    const reader = season();
    const slugs = Array.from({ length: 12 }, (_, i) => `c${i}`);
    // when the badges are read
    await getMyBadges({
      season: { read: (...args) => (reads++, reader.read(...args)) },
      levels: levels().repository,
    }).execute({ userId: "me", competitionSlugs: slugs });
    // then the season is asked once
    expect(reads).toBe(1);
  });

  it("counts the finals of each day apart, heats left out by the reader", async () => {
    // given two finals on the same evening, in two competitions, both predicted
    const { progress } = await getMyBadges({
      season: season({
        finals: [
          { eventId: "e1", startsAt: startsAt.e1, competitionSlug: "c1" },
          { eventId: "e2", startsAt: startsAt.e2, competitionSlug: "c2" },
        ],
        predictedEventIds: ["e1", "e2"],
      }),
      levels: levels().repository,
    }).execute({ userId: "me", competitionSlugs: ["c1", "c2"] });
    // then each competition's day is a full day of its own
    expect(progress.find((b) => b.badge === "fidele")).toMatchObject({ current: 2 });
  });
});
