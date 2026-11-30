import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import {
  deleteManagerLeague,
  getManagerLeagueMembers,
  listAdminManagerLeagues,
  managerLeagueState,
  removeManagerMember,
  renameManagerLeague,
  type ManagerLeagueModerationRepository,
} from "./manager-league-moderation";

const NOW = new Date("2026-11-30T12:00:00.000Z");
const none = {
  mercatoOpenedAt: null,
  mercatoClosedAt: null,
  openRound: null,
  roundEndsAt: null,
  seasonEndedAt: null,
};

// Application tests do not import the infra layer: a few lines of fake are enough here.
function repository(
  overrides: Partial<ManagerLeagueModerationRepository> = {},
): ManagerLeagueModerationRepository & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    list: async () => [],
    members: async () => [],
    rename: async (id, name) => (calls.push(`rename ${id} ${name}`), "done"),
    removeMember: async (id, user) => (calls.push(`remove ${id} ${user}`), "done"),
    remove: async (id) => (calls.push(`delete ${id}`), "done"),
    ...overrides,
  };
}

describe("the state of a Manager league in the back-office", () => {
  it("waits while the mercato has not opened, even when it is planned", () => {
    expect(managerLeagueState(none, NOW)).toEqual({ kind: "waiting" });
    expect(
      managerLeagueState(
        {
          ...none,
          mercatoOpenedAt: "2026-12-01T12:00:00.000Z",
          openRound: 1,
          roundEndsAt: "2026-12-03T12:00:00.000Z",
        },
        NOW,
      ),
    ).toEqual({ kind: "waiting" });
  });

  it("tells the round under way and when it closes", () => {
    expect(
      managerLeagueState(
        {
          ...none,
          mercatoOpenedAt: "2026-11-28T12:00:00.000Z",
          openRound: 2,
          roundEndsAt: "2026-12-01T12:00:00.000Z",
        },
        NOW,
      ),
    ).toEqual({ kind: "mercato", round: 2, roundEndsAt: "2026-12-01T12:00:00.000Z" });
  });

  it("is in season once the mercato closed, over once the honours are given", () => {
    const closed = {
      ...none,
      mercatoOpenedAt: "2026-11-01T12:00:00.000Z",
      mercatoClosedAt: "2026-11-05T12:00:00.000Z",
    };
    expect(managerLeagueState(closed, NOW)).toEqual({ kind: "season" });
    expect(
      managerLeagueState({ ...closed, seasonEndedAt: "2026-11-29T12:00:00.000Z" }, NOW),
    ).toEqual({ kind: "over", endedAt: "2026-11-29T12:00:00.000Z" });
  });
});

describe("the admin moderates the Manager leagues", () => {
  it("lists the leagues and the participants of one", async () => {
    const member = {
      userId: "u1",
      pseudo: "Gazelle",
      bib: { number: 7, color: "blue" as const },
      isOwner: true,
      joinedAt: "2026-11-01T00:00:00.000Z",
      teamSize: 8,
      budgetLeft: 12,
    };
    const manager = repository({
      list: async () => [
        {
          id: "m1",
          name: "Les Pointes",
          isPublic: false,
          owner: "Gazelle",
          createdAt: "2026-11-01T00:00:00.000Z",
          memberCount: 4,
          competitions: ["Meeting de Paris"],
          state: { kind: "season" },
        },
      ],
      members: async () => [member],
    });
    expect((await listAdminManagerLeagues({ manager }).execute()).map((l) => l.name)).toEqual([
      "Les Pointes",
    ]);
    expect(await getManagerLeagueMembers({ manager }).execute({ leagueId: "m1" })).toEqual([
      member,
    ]);
  });

  it("renames a league with the rules of its creation", async () => {
    const manager = repository();
    await renameManagerLeague({ manager }).execute({ leagueId: "m1", name: "  Ligue   Propre " });
    expect(manager.calls).toEqual(["rename m1 Ligue Propre"]);
  });

  it.each([
    ["x", "LEAGUE_NAME_INVALID"],
    ["connard", "LEAGUE_NAME_BANNED"],
  ])("refuses to rename a league to %j with %s", async (name, code) => {
    const manager = repository();
    await expect(
      renameManagerLeague({ manager }).execute({ leagueId: "m1", name }),
    ).rejects.toEqual(new UseCaseError(code as "LEAGUE_NAME_INVALID"));
    expect(manager.calls).toEqual([]);
  });

  it("removes a participant, never the creator", async () => {
    const manager = repository({
      removeMember: async (_id, user) => (user === "owner" ? "owner" : "done"),
    });
    await removeManagerMember({ manager }).execute({ leagueId: "m1", userId: "u2" });
    await expect(
      removeManagerMember({ manager }).execute({ leagueId: "m1", userId: "owner" }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_OWNER_STAYS"));
  });

  it("deletes a league, and says when it is already gone", async () => {
    const manager = repository();
    await deleteManagerLeague({ manager }).execute({ leagueId: "m1" });
    expect(manager.calls).toEqual(["delete m1"]);
    await expect(
      deleteManagerLeague({ manager: repository({ remove: async () => "unknown" }) }).execute({
        leagueId: "m1",
      }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
  });

  it("refuses a player who is not admin", async () => {
    const manager = repository({
      list: async () => "not_admin",
      remove: async () => "not_admin",
    });
    await expect(listAdminManagerLeagues({ manager }).execute()).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
    await expect(deleteManagerLeague({ manager }).execute({ leagueId: "m1" })).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });
});
