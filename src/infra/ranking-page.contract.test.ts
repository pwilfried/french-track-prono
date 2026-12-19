import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { RankingLine } from "@/application/rankings";

import { createTestEvent, sql } from "./contract/database";
import { rankingPageContract, type RankingPageWorld } from "./contract/ranking-page.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryRankingPageRepository, createSupabaseRankingPageRepository } from "./index";

const newPseudo = () => `Joueur ${crypto.randomUUID().slice(0, 8)}`;

rankingPageContract("in-memory fake", async () => {
  const competitions: [string, string] = ["c1", "c2"];
  const lines: Record<string, RankingLine[]> = { c1: [], c2: [] };
  const me = crypto.randomUUID();
  const clubs = new Map<string, string>();
  return {
    pages: createInMemoryRankingPageRepository(lines, { me }),
    competitions,
    async score(points, options = {}) {
      const userId = options.me ? me : crypto.randomUUID();
      const pseudo = newPseudo();
      points.forEach((p, i) => {
        if (p === null) return;
        lines[competitions[i]!]!.push({
          userId,
          pseudo,
          bib: { number: 7, color: "blue" },
          ...(options.clubId ? { clubId: options.clubId, club: clubs.get(options.clubId) } : {}),
          points: p,
          reasons: options.perfect && i === 0 ? [{ kind: "perfect_podium" }] : [],
          eventId: `e${i}`,
          eventStartsAt: "2026-11-23T19:00:00.000Z",
        });
      });
      return pseudo;
    },
    async club() {
      const id = crypto.randomUUID();
      const name = `Club page ${id.slice(0, 8)}`;
      clubs.set(id, name);
      return { id, name };
    },
  };
});

describe("the in-memory ranking page", () => {
  const line = (
    userId: string,
    points: number,
    eventId: string,
    perfect: boolean,
  ): RankingLine => ({
    userId,
    pseudo: userId.toUpperCase(),
    bib: { number: 7, color: "blue" },
    points,
    reasons: perfect ? [{ kind: "perfect_podium" }] : [],
    eventId,
    eventStartsAt: "2026-11-23T19:00:00.000Z",
  });

  it("gives the same page whatever the order the predictions arrive in", async () => {
    const arbitraryLines = fc.array(
      fc.record({
        userId: fc.constantFrom("ana", "bob", "cyd", "dan", "eve", "fay"),
        points: fc.integer({ min: 0, max: 28 }),
        eventId: fc.constantFrom("e1", "e2", "e3"),
        perfect: fc.boolean(),
      }),
      { maxLength: 30 },
    );
    await fc.assert(
      fc.asyncProperty(arbitraryLines, fc.integer({ min: 0, max: 6 }), async (drawn, offset) => {
        const lines = drawn.map((l) => line(l.userId, l.points, l.eventId, l.perfect));
        const read = (ordered: RankingLine[]) =>
          createInMemoryRankingPageRepository({ c: ordered }, { me: "cyd" }).page({
            competitionSlugs: ["c"],
            offset,
            limit: 2,
          });
        expect(await read([...lines].reverse())).toEqual(await read(lines));
      }),
    );
  });
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  rankingPageContract("Supabase (local)", async (): Promise<RankingPageWorld> => {
    const reader = await signedInPlayer(url, key);
    const events = [createTestEvent(), createTestEvent()];
    return {
      pages: createSupabaseRankingPageRepository(reader.client),
      competitions: [events[0]!.competitionSlug, events[1]!.competitionSlug],
      async score(points, options = {}) {
        // Another player needs no session: made in SQL (fictional address).
        const userId = options.me
          ? reader.userId
          : sql(`with u as (
                insert into auth.users (id, email)
                values (gen_random_uuid(), 'ranking-page-${crypto.randomUUID()}@example.test')
                returning id
              )
              insert into profiles (id, pseudo, age_confirmed_at)
              select id, '${newPseudo()}', now() from u returning id`);
        if (options.clubId) {
          sql(`update profiles set club_id = '${options.clubId}' where id = '${userId}'`);
        }
        points.forEach((p, i) => {
          if (p === null) return;
          const detail =
            options.perfect && i === 0 ? { reasons: [{ kind: "perfect_podium" }] } : {};
          sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
            select '${userId}', competition_id, id, 'prediction', ${p}, 'prediction',
                   '${JSON.stringify(detail)}'::jsonb
            from events where id = '${events[i]!.eventId}'`);
        });
        return sql(`select pseudo from profiles where id = '${userId}'`);
      },
      async club() {
        const name = `Club page ${crypto.randomUUID().slice(0, 8)}`;
        const id = sql(`insert into clubs (name, source, validated)
          values ('${name}', 'import', true) returning id`);
        return { id, name };
      },
    };
  });
} else {
  describe("Supabase ranking page repository", () => {
    const message = "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set";
    if (process.env.REQUIRE_SUPABASE_TESTS) {
      it("has a local Supabase configured", () => {
        throw new Error(message);
      });
    } else {
      it.skip(`is skipped: ${message}`, () => {});
    }
  });
}
