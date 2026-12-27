import { createClient } from "@supabase/supabase-js";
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
    reportPseudo: async (playerId) => store.reportPseudo(playerId),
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
      async reportPseudo(playerId) {
        sql(`insert into pseudo_reports (player_id, pseudo, user_id, reason)
          select id, pseudo, '${player.userId}', 'offensive' from profiles where id = '${playerId}'`);
      },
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
      // The thief copied both tokens. The player's own client would drop its session once refused.
      const { session } = (await stolen.client.auth.getSession()).data;
      const { access_token, refresh_token } = session!;
      const headers = { apikey: key, Authorization: `Bearer ${access_token}` };
      const auth = async (method: string, path: string, body?: object) => {
        const response = await fetch(`${url}/auth/v1/${path}`, {
          method,
          headers: { ...headers, "Content-Type": "application/json" },
          body: body && JSON.stringify(body),
        });
        return { ok: response.ok, code: (await response.json()).error_code };
      };
      expect(await auth("GET", "user")).toMatchObject({ ok: true });

      const moderation = createSupabasePlayerModerationRepository(admin.client);
      expect(await moderation.signOutEverywhere(stolen.userId)).toBe("done");

      // The app asks the auth server on each page: signed out at once.
      const closed = { ok: false, code: "session_not_found" };
      expect(await auth("GET", "user")).toEqual(closed);
      const email = `thief-${crypto.randomUUID()}@example.test`;
      expect(await auth("PUT", "user", { email })).toEqual(closed);
      expect(await auth("POST", "token?grant_type=refresh_token", { refresh_token })).toMatchObject(
        { ok: false },
      );
      // The API still takes the token: the functions themselves refuse (« sign in first »).
      const thief = createClient(url, key, { global: { headers } });
      const refused = { code: "42501", message: "sign in first" };
      expect((await thief.rpc("delete_my_account")).error).toMatchObject(refused);
      const device = {
        p_endpoint: `https://push.example.test/${crypto.randomUUID()}`,
        p_p256dh: "key",
        p_auth: "secret",
      };
      expect((await thief.rpc("save_push_subscription", device)).error).toMatchObject(refused);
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
