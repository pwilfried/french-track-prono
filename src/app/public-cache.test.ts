import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { EventReader } from "@/application/list-events";
import { listEvents } from "@/application/list-events";
import { getGeneralRankingPage, type RankingPageRepository } from "@/application/ranking-page";
import type { RankingLine } from "@/application/rankings";
import type { ScoringRuleRepository } from "@/application/scoring-rules";
import type { EventDetail } from "@/domain/event";
import { DEFAULT_OUTFIT } from "@/domain/outfit";
import { createInMemoryRankingPageRepository } from "@/infra";

import {
  cachedEventReader,
  cachedRankingPages,
  cachedScale,
  PUBLIC_TAGS,
  STALE_AFTER,
  type Memo,
  type PublicChange,
  type PublicTag,
} from "./public-cache";

/** A cache shared by "requests", as the Next.js data cache is: invalidated by tag. */
function fakeCache() {
  const entries = new Map<string, { value: unknown; tags: readonly PublicTag[] }>();
  const memo: Memo =
    (read, key, tags) =>
    async (...args) => {
      const id = JSON.stringify([key, ...args]);
      const hit = entries.get(id);
      if (hit) return hit.value as Awaited<ReturnType<typeof read>>;
      const value = await read(...args);
      entries.set(id, { value, tags });
      return value;
    };
  const invalidate = (change: PublicChange) => {
    for (const [id, entry] of entries)
      if (entry.tags.some((t) => (STALE_AFTER[change] as readonly string[]).includes(t)))
        entries.delete(id);
  };
  return { memo, invalidate };
}

const event = (startsAt: string, lockAt: string): EventDetail => ({
  id: "e1",
  slug: "100m-f",
  discipline: "100 m",
  gender: "F",
  startsAt,
  lockAt,
  isFeatured: false,
  status: "upcoming",
  round: "final",
  entries: [],
  results: [],
  subDisciplines: [],
  previousRounds: [],
});

/** The database, as the admin changes it; counts the reads that reach it. */
function database(initial: EventDetail) {
  let stored = initial;
  const reads = { list: 0, find: 0 };
  const reader: EventReader = {
    async listByCompetition() {
      reads.list += 1;
      return [stored];
    },
    async findBySlug() {
      reads.find += 1;
      return stored;
    },
  };
  return { reader, reads, set: (e: EventDetail) => (stored = e) };
}

describe("public data cache", () => {
  it("does not read the events again on a second page load while the cache is fresh", async () => {
    const db = database(event("2026-09-11T18:00:00.000Z", "2026-09-11T17:00:00.000Z"));
    const cache = fakeCache();

    // Given a first page load
    await listEvents({ events: cachedEventReader(db.reader, cache.memo) }).execute({
      competitionSlug: "uc-2026",
    });
    // When the player opens another page needing the same events
    const second = await listEvents({ events: cachedEventReader(db.reader, cache.memo) }).execute({
      competitionSlug: "uc-2026",
    });

    // Then the database was read once
    expect(db.reads.list).toBe(1);
    expect(second).toHaveLength(1);
  });

  it("shows the new time on the next page load once the admin edits an event time", async () => {
    const db = database(event("2026-09-11T18:00:00.000Z", "2026-09-11T17:00:00.000Z"));
    const cache = fakeCache();
    const load = () =>
      listEvents({ events: cachedEventReader(db.reader, cache.memo) }).execute({
        competitionSlug: "uc-2026",
      });
    await load();

    // When the admin moves the event an hour later (the action invalidates its tags)
    db.set(event("2026-09-11T19:00:00.000Z", "2026-09-11T18:00:00.000Z"));
    cache.invalidate("event");

    // Then the next page load shows the new time and lock
    const [shown] = await load();
    expect(shown?.startsAt).toBe("2026-09-11T19:00:00.000Z");
    expect(shown?.lockAt).toBe("2026-09-11T18:00:00.000Z");
  });

  it("always reads one event fresh, so its lock time is never served from the cache", async () => {
    const db = database(event("2026-09-11T18:00:00.000Z", "2026-09-11T17:00:00.000Z"));
    const reader = cachedEventReader(db.reader, fakeCache().memo);

    await reader.findBySlug("uc-2026", "100m-f");
    await reader.findBySlug("uc-2026", "100m-f");

    expect(db.reads.find).toBe(2);
  });

  it("makes the event lists stale after every admin change that touches an event", () => {
    const eventChanges: PublicChange[] = ["competition", "event", "startList", "odds", "result"];
    for (const change of eventChanges) expect(STALE_AFTER[change]).toContain("events");
    expect(STALE_AFTER.discipline).toContain("disciplines");
    expect(STALE_AFTER.discipline).toContain("scale");
    expect(STALE_AFTER.scale).toContain("scale");
  });

  it("reads the scale of a competition again after a change of the scale or of its events", async () => {
    const reads: string[] = [];
    const repository = {
      ofCompetition: async (slug: string) => {
        reads.push(slug);
        return [];
      },
    } as unknown as ScoringRuleRepository;
    const cache = fakeCache();
    const scale = cachedScale(repository, cache.memo);

    await scale.ofCompetition("europe");
    await scale.ofCompetition("europe");
    expect(reads).toEqual(["europe"]);
    cache.invalidate("scale");
    await scale.ofCompetition("europe");
    cache.invalidate("event");
    await scale.ofCompetition("europe");
    expect(reads).toHaveLength(3);
  });

  it("makes the rankings stale once points are computed or a player's line changes", () => {
    expect(STALE_AFTER.result).toContain("rankings");
    expect(STALE_AFTER.player).toContain("rankings");
  });

  it("makes the event lists stale when an athlete is corrected, the rankings when a club is", () => {
    expect(STALE_AFTER.athlete).toContain("events");
    expect(STALE_AFTER.club).toContain("rankings");
  });

  it("only knows public tags", () => {
    for (const tags of Object.values(STALE_AFTER))
      for (const tag of tags) expect(PUBLIC_TAGS).toContain(tag);
  });
});

const line = (userId: string, pseudo: string, points: number): RankingLine => ({
  userId,
  pseudo,
  outfit: { ...DEFAULT_OUTFIT, number: 7, color: "blue" },
  points,
  reasons: [],
  eventId: "e1",
  eventStartsAt: "2026-09-11T18:00:00.000Z",
});

describe("cached rankings", () => {
  it("reads a page of the ranking once for every visitor while the cache is fresh", async () => {
    let reads = 0;
    const db = createInMemoryRankingPageRepository({ "uc-2026": [line("ana", "Ana", 24)] });
    const counted: RankingPageRepository = {
      ...db,
      page: (query) => ((reads += 1), db.page(query)),
    };
    const cache = fakeCache();

    // Given a visitor opens the ranking, when another one opens it too
    const general = () =>
      getGeneralRankingPage({ pages: cachedRankingPages(counted, cache.memo) }).execute({
        competitionSlugs: ["uc-2026"],
      });
    await general();
    const { rows } = await general();

    // Then the database was read once, and both see Ana first
    expect(reads).toBe(1);
    expect(rows[0]?.pseudo).toBe("Ana");
  });

  it("shows the new points on the next page load once the points are computed", async () => {
    const lines: Record<string, RankingLine[]> = { "uc-2026": [line("ana", "Ana", 3)] };
    const cache = fakeCache();
    const ranked = cachedRankingPages(createInMemoryRankingPageRepository(lines), cache.memo);
    const query = { competitionSlugs: ["uc-2026"], offset: 0, limit: 50 };
    await ranked.page(query);

    // When the admin computes the points of a final
    lines["uc-2026"] = [line("ana", "Ana", 27)];
    cache.invalidate("result");

    // Then the ranking shows them
    expect((await ranked.page(query)).lines[0]?.points).toBe(27);
  });
});

/**
 * #824: the shared cache holds the same thing for everyone. Every cached read is built on the
 * anonymous client, never on the player's session (cookies, their id, their own rows).
 */
describe("no player data in the shared cache", () => {
  const source = readFileSync("src/app/public-data.ts", "utf8");

  it("builds every cached read on the anonymous Supabase client", () => {
    const factories = source.match(/^export const public\w+ = \(\) =>[\s\S]*?;$/gm) ?? [];
    expect(factories.length).toBeGreaterThanOrEqual(5);
    for (const factory of factories) expect(factory).toContain("createPublicSupabaseClient()");
  });

  it("never reads the session, the cookies or the current player", () => {
    for (const forbidden of [
      "./session",
      "next/headers",
      "cookies",
      "createSessionClient",
      "getSessionClient",
      "getCurrentUser",
      "createServiceRoleClient",
      "userId",
    ])
      expect(source).not.toContain(forbidden);
  });

  it("keys a cached ranking on the query only, so two visitors share one entry", async () => {
    const keys: string[] = [];
    const memo: Memo =
      (read, key) =>
      (...args) => {
        keys.push(JSON.stringify([key, ...args]));
        return read(...args);
      };
    const ranked = cachedRankingPages(createInMemoryRankingPageRepository({}), memo);
    const query = { competitionSlugs: ["uc-2026"], offset: 0, limit: 50 };

    await ranked.page(query);

    expect(keys).toEqual([JSON.stringify(["ranking-page-outfits", query])]);
  });
});
