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
  /** Another player reports the pseudo of this one. */
  reportPseudo(playerId: string): Promise<void>;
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
        suspended: false,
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

      await w.admin.suspend(id, "for_good", "Spam");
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

    it("suspends a player for 7 days, who stays in the rankings, then lifts it", async () => {
      const w = await world();
      const id = await w.newPlayer(`Suspendu ${tag()}`);
      const line = { line: expect.any(String) };

      expect(await w.admin.suspend(id, "7_days", "Spam")).toEqual(line);
      expect(await w.admin.suspend(id, "for_good", "Spam")).toBe("already_suspended");
      expect(await byId(w.admin, id)).toMatchObject({ id, suspended: true });
      expect(await w.admin.blockedIds()).not.toContain(id);
      const suspended = await w.admin.file(id);
      if (!suspended || suspended === "not_admin") throw new Error("no file");
      const [sanction] = suspended.sanctions;
      expect(sanction).toMatchObject({ kind: "suspension", reason: "Spam", running: true });
      expect(Date.parse(sanction.endsAt!) - Date.parse(sanction.startsAt)).toBe(7 * 86_400_000);

      expect(await w.admin.liftSuspension(id)).toEqual(line);
      expect(await w.admin.liftSuspension(id)).toBe("not_suspended");
      expect(await byId(w.admin, id)).toMatchObject({ id, suspended: false });
      expect(await w.admin.file(id)).toMatchObject({
        sanctions: [{ running: false, lifted: true }],
      });
    });

    it("gives the file of a player, never their e-mail", async () => {
      const w = await world();
      const t = tag();
      const id = await w.newPlayer(`Fiche ${t}`);
      await w.joinLeague(id, `Ligue ${t}`);
      const leagues = await w.admin.leaguesOf(id);
      const file = await w.admin.file(id);

      expect(file).toEqual({
        ownedLeagues: leagues !== "not_admin" && leagues.map((l) => l.id),
        predictions: [],
        managerTeams: [],
        trophies: [],
        reports: [],
        sanctions: [],
        support: {
          lastSignInAt: expect.any(String),
          emailConfirmed: true,
          demo: true,
          notified: false,
          reminders: null,
        },
      });
      expect(JSON.stringify(file)).not.toContain("@");
      expect(await w.admin.file(crypto.randomUUID())).toBeNull();
    });

    it("deletes a player", async () => {
      const w = await world();
      const t = tag();
      const id = await w.newPlayer(`Parti ${t}`);

      expect(await w.admin.remove(id, "Spam")).toBe("done");
      expect(await byId(w.admin, id)).toBeNull();
      expect(await w.admin.remove(id, "Spam")).toBe("unknown");
    });

    it("replaces a reported pseudo once, with a warning, and its reports wait no more", async () => {
      const w = await world();
      const id = await w.newPlayer(`Choquant ${tag()}`);
      await w.reportPseudo(id);
      expect(await byId(w.admin, id)).toMatchObject({ reports: 1 });

      expect(await w.admin.replacePseudo(id, "Pseudo inapproprié")).toEqual({
        line: expect.any(String),
      });
      expect(await w.admin.replacePseudo(id, "Pseudo inapproprié")).toBe("already_replaced");
      expect(await byId(w.admin, id)).toMatchObject({
        id,
        pseudo: expect.stringMatching(/^Joueur_\d{4,6}$/),
        reports: 0,
      });
      expect(await w.admin.file(id)).toMatchObject({
        sanctions: [{ kind: "warning", reason: "Pseudo inapproprié" }],
      });
    });

    it("dismisses the reports on a pseudo, which stays", async () => {
      const w = await world();
      const pseudo = `Correct ${tag()}`;
      const id = await w.newPlayer(pseudo);
      await w.reportPseudo(id);

      expect(await w.admin.dismissPseudoReports(id)).toBe("done");
      expect(await byId(w.admin, id)).toMatchObject({ pseudo, reports: 0 });
      expect(await w.admin.dismissPseudoReports(id)).toBe("done");
      expect(await w.admin.dismissPseudoReports(crypto.randomUUID())).toBe("unknown");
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

    it("never suspends, deletes, renames nor signs out an admin", async () => {
      const w = await world();
      expect(await w.admin.suspend(w.adminId, "7_days", "Spam")).toBe("unknown");
      expect(await w.admin.remove(w.adminId, "Spam")).toBe("unknown");
      expect(await w.admin.replacePseudo(w.adminId, "Spam")).toBe("unknown");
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
      expect(await w.notAdmin.file(id)).toBe("not_admin");
      expect(await w.notAdmin.suspend(id, "7_days", "Spam")).toBe("not_admin");
      expect(await w.notAdmin.liftSuspension(id)).toBe("not_admin");
      expect(await w.notAdmin.remove(id, "Spam")).toBe("not_admin");
      expect(await w.notAdmin.replacePseudo(id, "Spam")).toBe("not_admin");
      expect(await w.notAdmin.dismissPseudoReports(id)).toBe("not_admin");
      expect(await w.notAdmin.signOutEverywhere(id)).toBe("not_admin");
    });
  });
}
