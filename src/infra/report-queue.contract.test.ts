import { describe, it } from "vitest";

import type { QueuedReport } from "@/application/report-queue";

import { sql } from "./contract/database";
import { reportQueueContract } from "./contract/report-queue.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryReportQueue, createSupabaseReportQueueRepository } from "./index";

reportQueueContract("in-memory fake", async () => {
  const store = createInMemoryReportQueue();
  const now = "2026-12-26T10:00:00.000Z";
  const author = (id: string, isAdmin: boolean): QueuedReport["author"] => ({
    id,
    pseudo: id,
    joinedAt: now,
    isAdmin,
    suspended: false,
    provisional: false,
    warnings: 0,
    suspensions: 0,
    lastSanctionAt: null,
  });
  const reportLeague = (id: string, owner: string, isAdmin: boolean) => {
    const league = "Les Foulées";
    store.add({
      kind: "league",
      id,
      league,
      players: 1,
      lastAt: now,
      author: author(owner, isAdmin),
    });
    return id;
  };
  return {
    admin: store.session({ isAdmin: true }),
    notAdmin: store.session({ isAdmin: false }),
    authorId: "kiko",
    authorPseudo: "kiko",
    adminAuthorId: "boss",
    async reportMessage() {
      store.add({
        kind: "message",
        id: "m1",
        code: "rematch",
        league: "Les Foulées",
        moment: "streak",
        players: 2,
        lastAt: now,
        author: author("kiko", false),
      });
      return "m1";
    },
    reportLeague: async () => reportLeague("l1", "kiko", false),
    async reportPseudo() {
      store.add({
        kind: "pseudo",
        id: "kiko",
        code: "advertising",
        players: 1,
        lastAt: now,
        author: author("kiko", false),
      });
    },
    reportAdminLeague: async () => reportLeague("l2", "boss", true),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  reportQueueContract("Supabase (local)", async () => {
    const [admin, author, player, other] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    await promoteToAdmin(admin);
    const newLeague = (owner: string) =>
      sql(`insert into leagues (name, owner_id, is_public)
        values ('Les Foulées', '${owner}', true) returning id`);
    const reportLeague = (owner: string) => {
      const league = newLeague(owner);
      sql(`insert into league_reports (league_id, user_id)
        values ('${league}', '${player.userId}')`);
      return league;
    };
    return {
      admin: createSupabaseReportQueueRepository(admin.client),
      notAdmin: createSupabaseReportQueueRepository(player.client),
      authorId: author.userId,
      authorPseudo: sql(`select pseudo from profiles where id = '${author.userId}'`),
      adminAuthorId: admin.userId,
      async reportMessage() {
        const league = newLeague(author.userId);
        sql(`insert into league_moments (league_id, key, kind, user_id)
          values ('${league}', 'streak:queue', 'streak', '${player.userId}')`);
        const id = sql(`insert into moment_reactions (league_id, moment_key, user_id, kind, code)
          values ('${league}', 'streak:queue', '${author.userId}', 'message', 'rematch')
          returning id`);
        sql(`insert into moment_reaction_reports (reaction_id, user_id)
          values ('${id}', '${player.userId}'), ('${id}', '${other.userId}')`);
        return id;
      },
      reportLeague: async () => reportLeague(author.userId),
      async reportPseudo() {
        sql(`insert into pseudo_reports (player_id, pseudo, user_id, reason)
          select id, pseudo, '${player.userId}', 'advertising' from profiles
          where id = '${author.userId}'`);
      },
      reportAdminLeague: async () => reportLeague(admin.userId),
    };
  });
} else {
  describe("Supabase report queue repository", () => {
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
