import { describe, expect, it } from "vitest";

import { sql } from "./contract/database";
import { playerModerationContract } from "./contract/player-moderation.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryPlayerStore, createSupabasePlayerModerationRepository } from "./index";

playerModerationContract("in-memory fake", async () => {
  const store = createInMemoryPlayerStore([
    {
      id: "admin",
      pseudo: "Admin",
      bib: { number: 7, color: "blue" },
      isAdmin: true,
      joinedAt: "2026-11-01T00:00:00.000Z",
    },
  ]);
  return {
    admin: store.session({ isAdmin: true }),
    notAdmin: store.session({ isAdmin: false }),
    adminId: "admin",
    async newPlayer(pseudo, email) {
      const id = crypto.randomUUID();
      store.add(
        {
          id,
          pseudo,
          bib: { number: 8, color: "red" },
          isAdmin: false,
          joinedAt: new Date().toISOString(),
        },
        email,
      );
      return id;
    },
    sessionsOf: async (playerId) => store.sessionsOf(playerId),
    async joinLeague(playerId, name) {
      store.joinLeague(playerId, name);
    },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  playerModerationContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    return {
      admin: createSupabasePlayerModerationRepository(admin.client),
      notAdmin: createSupabasePlayerModerationRepository(player.client),
      adminId: admin.userId,
      async newPlayer(pseudo, email) {
        const other = await signedInPlayer(url, key);
        sql(
          `update profiles set pseudo = '${pseudo.replaceAll("'", "''")}' where id = '${other.userId}'`,
        );
        if (email) sql(`update auth.users set email = '${email}' where id = '${other.userId}'`);
        return other.userId;
      },
      sessionsOf: async (playerId) =>
        Number(sql(`select count(*) from auth.sessions where user_id = '${playerId}'`)),
      async joinLeague(playerId, name) {
        const league = sql(`insert into leagues (name, owner_id)
          values ('${name.replaceAll("'", "''")}', '${playerId}') returning id`);
        sql(`insert into league_members (league_id, user_id, role)
          values ('${league}', '${playerId}', 'owner')`);
      },
    };
  });

  // What is left to a thief once the admin signed the player out (#2381): the access token they
  // hold lives on for an hour at most, but neither renews nor does anything sensitive.
  describe("a stolen session, once closed by the admin", () => {
    it("neither renews, changes the address, deletes the account nor turns notifications on", async () => {
      const [admin, stolen] = await Promise.all([
        signedInPlayer(url, key),
        signedInPlayer(url, key),
      ]);
      await promoteToAdmin(admin);
      const moderation = createSupabasePlayerModerationRepository(admin.client);
      expect(await moderation.signOutEverywhere(stolen.userId)).toBe("done");

      const { client } = stolen;
      // The app asks the auth server on each page: signed out at once.
      expect((await client.auth.getUser()).error).not.toBeNull();
      const change = await client.auth.updateUser({
        email: `thief-${crypto.randomUUID()}@example.test`,
      });
      expect(change.error).not.toBeNull();
      expect((await client.rpc("delete_my_account")).error?.code).toBe("42501");
      const device = {
        p_endpoint: `https://push.example.test/${crypto.randomUUID()}`,
        p_p256dh: "key",
        p_auth: "secret",
      };
      expect((await client.rpc("save_push_subscription", device)).error?.code).toBe("42501");
      expect((await client.auth.refreshSession()).error).not.toBeNull();
      expect(sql(`select email_change from auth.users where id = '${stolen.userId}'`)).toBe("");
    });
  });
} else {
  describe("Supabase player moderation repository", () => {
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
