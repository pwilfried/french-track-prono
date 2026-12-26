import { describe, expect, it } from "vitest";

import type { PlayerModerationRepository } from "@/application/player-moderation";
import type { PlayerFilter } from "@/domain/player-search";

export type PlayerModerationWorld = {
  admin: PlayerModerationRepository;
  notAdmin: PlayerModerationRepository;
  /** A new player with this pseudo, and this address if given; returns their id. */
  newPlayer(pseudo: string, email?: string): Promise<string>;
  /** The id of an admin. */
  adminId: string;
  /** On how many devices the player is signed in. */
  sessionsOf(playerId: string): Promise<number>;
  /** The player is alone in a new league with this name. */
  joinLeague(playerId: string, name: string): Promise<void>;
};

const byId = (repository: PlayerModerationRepository, id: string) => repository.find(id);

// Letters only, 16 per character: a digit becomes g to p (the old "x" for every digit made
// "Zmxxxxxx" common enough for two tests of one run to collide).
const tag = () =>
  `Zm${crypto
    .randomUUID()
    .slice(0, 6)
    .replace(/[0-9]/g, (d) => String.fromCharCode(103 + Number(d)))}`;

/** Contract of the PlayerModerationRepository port (#343), run against the fake AND Supabase. */
export function playerModerationContract(
  name: string,
  world: () => Promise<PlayerModerationWorld>,
) {
  describe(`PlayerModerationRepository contract: ${name}`, () => {
    it("lists a new player with their figures, never their e-mail", async () => {
      const w = await world();
      const t = tag();
      const id = await w.newPlayer(`Éloïse ${t}`);

      const found = await byId(w.admin, id);
      expect(found).toMatchObject({
        pseudo: `Éloïse ${t}`,
        blocked: false,
        isAdmin: false,
        club: null,
        points: 0,
        predictions: 0,
        leagues: 0,
        reports: 0,
      });
      expect(found && found !== "not_admin" && Date.parse(found.lastActiveAt) > 0).toBe(true);
      expect(JSON.stringify(found)).not.toContain("@");
    });

    it("searches the pseudos a page at a time, the newest first", async () => {
      const w = await world();
      const t = tag();
      const ids = [await w.newPlayer(`Éloïse ${t}`), await w.newPlayer(`Zoé ${t}`)];
      const search = (query: string, offset = 0, limit = 30) =>
        w.admin.list({ query, filter: "all", offset, limit });

      const found = await search(t.toLowerCase());
      expect(found).toMatchObject({ total: 2 });
      expect(found !== "not_admin" && found.players.map((p) => p.id).sort()).toEqual(
        [...ids].sort(),
      );
      expect(await search(`${t} eloise`)).toMatchObject({ players: [{ id: ids[0] }], total: 1 });
      const second = await search(t, 1, 1);
      expect(second).toMatchObject({ total: 2 });
      expect(second !== "not_admin" && second.players).toEqual(
        found !== "not_admin" && found.players.slice(1),
      );
      expect(await search(`${t} personne`)).toEqual({ players: [], total: 0 });
    });

    it("filters the players, and counts them", async () => {
      const w = await world();
      const t = tag();
      const id = await w.newPlayer(`Filtre ${t}`);
      const kept = async (filter: PlayerFilter) => {
        const page = await w.admin.list({ query: t, filter, offset: 0, limit: 30 });
        return page !== "not_admin" && page.players.some((p) => p.id === id);
      };
      expect(await kept("blocked")).toBe(false);
      expect(await kept("idle")).toBe(false);
      expect(await kept("reported")).toBe(false);
      expect(await kept("fresh")).toBe(true);
      expect(await kept("no_prediction")).toBe(true);

      await w.admin.setBlocked(id, true);
      expect(await kept("blocked")).toBe(true);
      expect(await w.admin.blockedIds()).toContain(id);
      const counts = await w.admin.counts();
      if (counts === "not_admin") throw new Error("the admin is refused");
      expect(counts.blocked).toBeGreaterThanOrEqual(1);
      expect(counts.all).toBeGreaterThan(counts.blocked);
    });

    it("finds a player by their exact address only, ten times a minute", async () => {
      const w = await world();
      const t = tag().toLowerCase();
      const id = await w.newPlayer(`Perdu ${t}`, `perdu.${t}@example.test`);

      expect(await w.admin.findIdByEmail(`Perdu.${t}@EXAMPLE.test`)).toBe(id);
      expect(await w.admin.findIdByEmail(`perdu.${t}@example`)).toBeNull();
      for (let i = 2; i < 10; i++) await w.admin.findIdByEmail(`perdu.${t}@example.test`);
      expect(await w.admin.findIdByEmail(`perdu.${t}@example.test`)).toBe("too_many");
    });

    it("gives the leagues of a player with their rank", async () => {
      const w = await world();
      const t = tag();
      const id = await w.newPlayer(`Ligueur ${t}`);
      expect(await w.admin.leaguesOf(id)).toEqual([]);

      await w.joinLeague(id, `Ligue ${t}`);
      const leagues = await w.admin.leaguesOf(id);
      expect(
        leagues !== "not_admin" &&
          leagues.map(({ name, memberCount, rank }) => ({ name, memberCount, rank })),
      ).toEqual([{ name: `Ligue ${t}`, memberCount: 1, rank: 1 }]);
      expect((await byId(w.admin, id)) as { leagues: number }).toMatchObject({ leagues: 1 });
    });

    it("blocks, then unblocks a player", async () => {
      const w = await world();
      const t = tag();
      const id = await w.newPlayer(`Bloqué ${t}`);

      expect(await w.admin.setBlocked(id, true)).toBe("done");
      expect(await byId(w.admin, id)).toMatchObject({ id, blocked: true });

      expect(await w.admin.setBlocked(id, false)).toBe("done");
      expect(await byId(w.admin, id)).toMatchObject({ id, blocked: false });
    });

    it("deletes a player", async () => {
      const w = await world();
      const t = tag();
      const id = await w.newPlayer(`Parti ${t}`);

      expect(await w.admin.remove(id)).toBe("done");
      expect(await byId(w.admin, id)).toBeNull();
      expect(await w.admin.remove(id)).toBe("unknown");
    });

    it("renames a player, never to a pseudo already taken whatever the case", async () => {
      const w = await world();
      const t = tag();
      const id = await w.newPlayer(`Choquant ${t}`);
      await w.newPlayer(`Pris ${t}`);

      expect(await w.admin.rename(id, `pris ${t}`)).toBe("pseudo_taken");
      expect(await w.admin.rename(id, `Propre ${t}`)).toBe("done");
      expect(await byId(w.admin, id)).toMatchObject({ id, pseudo: `Propre ${t}` });
    });

    it("signs a player out of every device, and nobody else", async () => {
      const w = await world();
      const id = await w.newPlayer(`Volé ${tag()}`);
      const other = await w.newPlayer(`Tiers ${tag()}`);
      expect(await w.sessionsOf(id)).toBe(1);

      expect(await w.admin.signOutEverywhere(id)).toBe("done");
      expect(await w.sessionsOf(id)).toBe(0);
      expect(await w.sessionsOf(other)).toBe(1);
      // Asked again, nothing is left to close.
      expect(await w.admin.signOutEverywhere(id)).toBe("done");
    });

    it("never blocks, deletes, renames nor signs out an admin", async () => {
      const w = await world();
      expect(await w.admin.setBlocked(w.adminId, true)).toBe("unknown");
      expect(await w.admin.remove(w.adminId)).toBe("unknown");
      expect(await w.admin.rename(w.adminId, `Admin ${tag()}`)).toBe("unknown");
      expect(await w.admin.signOutEverywhere(w.adminId)).toBe("unknown");
    });

    it("refuses a player who is not admin", async () => {
      const w = await world();
      const id = await w.newPlayer(`Cible ${tag()}`);
      expect(await w.notAdmin.list({ query: "", filter: "all", offset: 0, limit: 30 })).toBe(
        "not_admin",
      );
      expect(await w.notAdmin.find(id)).toBe("not_admin");
      expect(await w.notAdmin.findIdByEmail("cible@example.test")).toBe("not_admin");
      expect(await w.notAdmin.counts()).toBe("not_admin");
      expect(await w.notAdmin.blockedIds()).toBe("not_admin");
      expect(await w.notAdmin.leaguesOf(id)).toBe("not_admin");
      expect(await w.notAdmin.setBlocked(id, true)).toBe("not_admin");
      expect(await w.notAdmin.remove(id)).toBe("not_admin");
      expect(await w.notAdmin.rename(id, `Pirate ${tag()}`)).toBe("not_admin");
      expect(await w.notAdmin.signOutEverywhere(id)).toBe("not_admin");
    });
  });
}
