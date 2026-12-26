import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import {
  countAdminPlayers,
  deletePlayer,
  dismissPseudoReports,
  findPlayerByEmail,
  getAdminPlayer,
  liftPlayerSuspension,
  listAdminPlayers,
  replacePlayerPseudo,
  signPlayerOut,
  suspendPlayer,
  type AdminPlayer,
  type PlayerModerationRepository,
  type PlayerPageQuery,
} from "./player-moderation";

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fakePlayers(isAdmin = true): PlayerModerationRepository & {
  all: AdminPlayer[];
  /** What the list was asked. */
  asked: PlayerPageQuery[];
  /** The addresses searched. */
  searched: string[];
  /** The players signed out of every device. */
  signedOut: string[];
  /** The reasons given to a suspension or a deletion. */
  given: string[];
} {
  const player = (id: string, pseudo: string, points: number): AdminPlayer => ({
    id,
    pseudo,
    bib: { number: 7, color: "blue" },
    suspended: false,
    isAdmin: false,
    joinedAt: "2026-11-01T00:00:00.000Z",
    club: null,
    points,
    predictions: 3,
    leagues: 1,
    lastActiveAt: "2026-11-09T00:00:00.000Z",
    reports: 0,
    rank: null,
  });
  const all: AdminPlayer[] = [
    player("p1", "Gazelle", 20),
    player("p2", "Guépard", 30),
    player("p3", "Haie", 20),
    player("p4", "Novice", 0),
  ];
  const find = (id: string) => all.find((p) => p.id === id);
  const asked: PlayerPageQuery[] = [];
  const searched: string[] = [];
  const signedOut: string[] = [];
  const given: string[] = [];
  return {
    all,
    asked,
    searched,
    signedOut,
    given,
    async list(query) {
      if (!isAdmin) return "not_admin";
      asked.push(query);
      return { players: all.slice(query.offset, query.offset + query.limit), total: all.length };
    },
    async find(id) {
      return isAdmin ? (find(id) ?? null) : "not_admin";
    },
    async findIdByEmail(email) {
      if (!isAdmin) return "not_admin";
      if (searched.length >= 2) return "too_many";
      searched.push(email);
      return email === "gazelle@example.test" ? "p1" : null;
    },
    async counts() {
      if (!isAdmin) return "not_admin";
      return {
        ...{ all: 4, reported: 0, blocked: 0, fresh: 0, idle: 0, no_prediction: 0 },
        ...{ activeWeek: 4, toHandle: 0 },
      };
    },
    async blockedIds() {
      return isAdmin ? all.filter((p) => p.suspended).map((p) => p.id) : "not_admin";
    },
    async leaguesOf(id) {
      if (!isAdmin) return "not_admin";
      return id === "p1" ? [{ id: "l1", name: "Team", memberCount: 8, rank: 1 }] : [];
    },
    async file() {
      throw new Error("not read here: see player-file.test.ts");
    },
    async suspend(id, length, reason) {
      if (!isAdmin) return "not_admin";
      const player = find(id);
      if (!player) return "unknown";
      if (player.suspended) return "already_suspended";
      player.suspended = true;
      given.push(`${length}: ${reason}`);
      return { line: "line-1" };
    },
    async liftSuspension(id) {
      if (!isAdmin) return "not_admin";
      const player = find(id);
      if (!player) return "unknown";
      if (!player.suspended) return "not_suspended";
      player.suspended = false;
      return { line: "line-2" };
    },
    async remove(id, reason) {
      if (!isAdmin) return "not_admin";
      const index = all.findIndex((p) => p.id === id);
      if (index < 0) return "unknown";
      all.splice(index, 1);
      given.push(`deleted: ${reason}`);
      return "done";
    },
    async signOutEverywhere(id) {
      if (!isAdmin) return "not_admin";
      if (!find(id)) return "unknown";
      signedOut.push(id);
      return "done";
    },
    async replacePseudo(id, reason) {
      if (!isAdmin) return "not_admin";
      const player = find(id);
      if (!player) return "unknown";
      if (player.pseudo === "Joueur_4821") return "already_replaced";
      player.pseudo = "Joueur_4821";
      given.push(`renamed: ${reason}`);
      return { line: "line-3" };
    },
    async dismissPseudoReports(id) {
      if (!isAdmin) return "not_admin";
      const player = find(id);
      if (!player) return "unknown";
      player.reports = 0;
      return "done";
    },
  };
}

describe("the admin moderates players", () => {
  it("opens the list on the first 30 players, then asks for what the admin searches", async () => {
    const players = fakePlayers();
    // when the admin opens the list, then looks for a suspended « gaz » and asks for more
    const first = await listAdminPlayers({ players }).execute();
    await listAdminPlayers({ players }).execute({ query: "gaz", filter: "blocked", offset: 30 });
    // then the repository is asked for that page only
    expect(first.total).toBe(4);
    expect(players.asked).toEqual([
      { query: "", filter: "all", offset: 0, limit: 30 },
      { query: "gaz", filter: "blocked", offset: 30, limit: 30 },
    ]);
  });

  it("finds a player by their whole e-mail address, whatever its case", async () => {
    const players = fakePlayers();
    const found = await findPlayerByEmail({ players }).execute({ email: " Gazelle@Example.test " });
    expect(found?.pseudo).toBe("Gazelle");
    expect(await findPlayerByEmail({ players }).execute({ email: "a@example.test" })).toBeNull();
  });

  it("never searches an address that cannot be one", async () => {
    const players = fakePlayers();
    await expect(findPlayerByEmail({ players }).execute({ email: "gazelle@" })).rejects.toEqual(
      new UseCaseError("EMAIL_INVALID"),
    );
    expect(players.searched).toEqual([]);
  });

  it("says when the admin searched too many addresses", async () => {
    const players = fakePlayers();
    const search = () => findPlayerByEmail({ players }).execute({ email: "a@example.test" });
    await search();
    await search();
    await expect(search()).rejects.toEqual(new UseCaseError("EMAIL_SEARCH_LIMIT"));
  });

  it("suspends a player with a reason, then lifts the suspension", async () => {
    const players = fakePlayers();
    const suspend = () =>
      suspendPlayer({ players }).execute({ playerId: "p1", length: "7_days", reason: " Spam " });
    // when the admin suspends Gazelle, the line of the log comes back to undo it
    expect(await suspend()).toEqual({ line: "line-1" });
    expect(players.given).toEqual(["7_days: Spam"]);
    await expect(suspend()).rejects.toEqual(new UseCaseError("PLAYER_ALREADY_SUSPENDED"));
    // then lifts it, once
    const lift = () => liftPlayerSuspension({ players }).execute({ playerId: "p1" });
    expect(await lift()).toEqual({ line: "line-2" });
    await expect(lift()).rejects.toEqual(new UseCaseError("PLAYER_NOT_SUSPENDED"));
  });

  it("deletes a player with a reason", async () => {
    const players = fakePlayers();
    await deletePlayer({ players }).execute({ playerId: "p1", reason: "Spam" });
    expect(players.all.map((p) => p.pseudo)).toEqual(["Guépard", "Haie", "Novice"]);
    expect(players.given).toEqual(["deleted: Spam"]);
  });

  it.each(["  ", "a".repeat(201)])("does nothing with the reason %j", async (reason) => {
    const players = fakePlayers();
    const invalid = new UseCaseError("SANCTION_REASON_INVALID");
    await expect(
      suspendPlayer({ players }).execute({ playerId: "p1", length: "for_good", reason }),
    ).rejects.toEqual(invalid);
    await expect(deletePlayer({ players }).execute({ playerId: "p1", reason })).rejects.toEqual(
      invalid,
    );
    expect(players.given).toEqual([]);
  });

  it("says when the player is gone", async () => {
    await expect(
      deletePlayer({ players: fakePlayers() }).execute({ playerId: "x", reason: "Spam" }),
    ).rejects.toEqual(new UseCaseError("PLAYER_UNKNOWN"));
  });

  it("signs a player whose account is stolen out of every device", async () => {
    const players = fakePlayers();
    await signPlayerOut({ players }).execute({ playerId: "p1" });
    expect(players.signedOut).toEqual(["p1"]);
    await expect(signPlayerOut({ players }).execute({ playerId: "x" })).rejects.toEqual(
      new UseCaseError("PLAYER_UNKNOWN"),
    );
  });

  it("replaces an offensive pseudo once, with a reason the player reads", async () => {
    // given Gazelle's pseudo shocks the other players
    const players = fakePlayers();
    const replace = () =>
      replacePlayerPseudo({ players }).execute({ playerId: "p1", reason: " Pseudo inapproprié " });
    // when the admin replaces it, then taps again
    expect(await replace()).toEqual({ line: "line-3" });
    // then she shows under the provisional one, warned once
    expect(players.all[0]!.pseudo).toBe("Joueur_4821");
    expect(players.given).toEqual(["renamed: Pseudo inapproprié"]);
    await expect(replace()).rejects.toEqual(new UseCaseError("PSEUDO_ALREADY_REPLACED"));
  });

  it.each(["  ", "a".repeat(201)])("replaces no pseudo with the reason %j", async (reason) => {
    const players = fakePlayers();
    await expect(
      replacePlayerPseudo({ players }).execute({ playerId: "p1", reason }),
    ).rejects.toEqual(new UseCaseError("SANCTION_REASON_INVALID"));
    expect(players.all[0]!.pseudo).toBe("Gazelle");
  });

  it("dismisses the reports on a pseudo", async () => {
    const players = fakePlayers();
    players.all[0]!.reports = 2;
    await dismissPseudoReports({ players }).execute({ playerId: "p1" });
    expect(players.all[0]).toMatchObject({ pseudo: "Gazelle", reports: 0 });
  });

  it("says when the player whose pseudo is reported is gone", async () => {
    const players = fakePlayers();
    const gone = new UseCaseError("PLAYER_UNKNOWN");
    await expect(
      replacePlayerPseudo({ players }).execute({ playerId: "x", reason: "Spam" }),
    ).rejects.toEqual(gone);
    await expect(dismissPseudoReports({ players }).execute({ playerId: "x" })).rejects.toEqual(
      gone,
    );
  });

  it("refuses a player who is not admin", async () => {
    const players = fakePlayers(false);
    await expect(listAdminPlayers({ players }).execute()).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
    await expect(countAdminPlayers({ players }).execute()).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
    await expect(getAdminPlayer({ players }).execute({ playerId: "p1" })).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
    await expect(
      findPlayerByEmail({ players }).execute({ email: "gazelle@example.test" }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
    await expect(
      suspendPlayer({ players }).execute({ playerId: "p1", length: "7_days", reason: "Spam" }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
    await expect(
      replacePlayerPseudo({ players }).execute({ playerId: "p1", reason: "Spam" }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
    await expect(dismissPseudoReports({ players }).execute({ playerId: "p1" })).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
    await expect(signPlayerOut({ players }).execute({ playerId: "p1" })).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });
});
