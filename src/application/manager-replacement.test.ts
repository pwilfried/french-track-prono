import { describe, expect, it } from "vitest";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { UseCaseError } from "./errors";
import {
  answerReplacement,
  cancelReplacement,
  getReplacementPlace,
  inviteReplacement,
  listReplaceable,
  listReplacementInvitations,
  listReplacementNotices,
  searchReplacement,
  type ManagerReplacementRepository,
  type ReplacementInvitation,
  type ReplacementNotice,
} from "./manager-replacement";

const outfit = { ...DEFAULT_OUTFIT, number: 27, color: "gold" } as const;
const numbers = { rank: 4, members: 8, points: 51, athletes: 12, roundsLeft: 4, roundsTotal: 6 };
const fusee = { leagueId: "gazelles", leavingId: "fusee" };

/** A repository whose every answer is given by the test; the calls are noted. */
function repository(overrides: Partial<ManagerReplacementRepository> = {}) {
  const calls: unknown[][] = [];
  const replacements: ManagerReplacementRepository = {
    search: async (...args) => (calls.push(["search", ...args]), []),
    place: async () => "not_allowed",
    invite: async (...args) => (calls.push(["invite", ...args]), "invited"),
    cancel: async () => "cancelled",
    received: async () => [],
    notices: async () => [],
    replaceable: async () => [],
    answer: async (...args) => (calls.push(["answer", ...args]), { leagueId: "gazelles" }),
    takeovers: async () => [],
    ...overrides,
  };
  return { ports: { replacements: replacements }, calls };
}

describe("searchReplacement", () => {
  it("looks a player up by the trimmed start of their pseudo", async () => {
    const found = [{ pseudo: "Kenji du 400", outfit, member: false }];
    const { ports, calls } = repository({
      search: async (...args) => (calls.push(["search", ...args]), found),
    });

    expect(await searchReplacement(ports).execute({ ...fusee, query: "  ken " })).toEqual(found);
    expect(calls).toEqual([["search", "gazelles", "fusee", "ken"]]);
  });

  it("finds nobody under three characters, without asking", async () => {
    const { ports, calls } = repository();

    expect(await searchReplacement(ports).execute({ ...fusee, query: " ke " })).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("refuses a search without the right on the place", async () => {
    const { ports } = repository({ search: async () => "not_allowed" });

    await expect(searchReplacement(ports).execute({ ...fusee, query: "ken" })).rejects.toEqual(
      new UseCaseError("MANAGER_REPLACE_NOT_ALLOWED"),
    );
  });

  it("refuses a player who searches without end", async () => {
    const { ports } = repository({ search: async () => "too_many" });

    await expect(searchReplacement(ports).execute({ ...fusee, query: "ken" })).rejects.toEqual(
      new UseCaseError("MANAGER_REPLACE_TOO_MANY_SEARCHES"),
    );
  });
});

describe("inviteReplacement", () => {
  it("invites the player of this pseudo for the place", async () => {
    const { ports, calls } = repository();

    await inviteReplacement(ports).execute({ ...fusee, pseudo: " Kenji du 400 " });

    expect(calls).toEqual([["invite", "gazelles", "fusee", "Kenji du 400"]]);
  });

  it("refuses an empty pseudo without asking", async () => {
    const { ports, calls } = repository();

    await expect(inviteReplacement(ports).execute({ ...fusee, pseudo: "  " })).rejects.toEqual(
      new UseCaseError("MANAGER_REPLACE_UNKNOWN_PLAYER"),
    );
    expect(calls).toEqual([]);
  });

  it.each([
    ["not_allowed", "MANAGER_REPLACE_NOT_ALLOWED"],
    ["active", "MANAGER_REPLACE_ACTIVE"],
    ["refused", "MANAGER_REPLACE_REFUSED"],
    ["mercato_not_open", "MANAGER_REPLACE_MERCATO_NOT_OPEN"],
    ["member", "MANAGER_REPLACE_MEMBER"],
    ["unknown_player", "MANAGER_REPLACE_UNKNOWN_PLAYER"],
    ["pending", "MANAGER_REPLACE_PENDING"],
    ["season_over", "MANAGER_REPLACE_SEASON_OVER"],
  ] as const)("says why an invitation is refused: %s", async (outcome, code) => {
    const { ports } = repository({ invite: async () => outcome });

    await expect(
      inviteReplacement(ports).execute({ ...fusee, pseudo: "Kenji du 400" }),
    ).rejects.toEqual(new UseCaseError(code));
  });
});

describe("answerReplacement", () => {
  it("takes the team and leads to its league", async () => {
    const { ports, calls } = repository();

    expect(
      await answerReplacement(ports).execute({ invitationId: "invitation-1", accept: true }),
    ).toBe("gazelles");
    expect(calls).toEqual([["answer", "invitation-1", true]]);
  });

  it.each([
    ["not_allowed", "MANAGER_REPLACE_NOT_ALLOWED"],
    ["expired", "MANAGER_REPLACE_EXPIRED"],
    ["member", "MANAGER_REPLACE_MEMBER"],
    ["season_over", "MANAGER_REPLACE_SEASON_OVER"],
    ["notice", "MANAGER_REPLACE_NOTICE"],
  ] as const)("says why an answer is refused: %s", async (outcome, code) => {
    const { ports } = repository({ answer: async () => outcome });

    await expect(
      answerReplacement(ports).execute({ invitationId: "invitation-1", accept: true }),
    ).rejects.toEqual(new UseCaseError(code));
  });
});

describe("the place, the invitations and their withdrawal", () => {
  it("refuses the place to a player without the right on it", async () => {
    const { ports } = repository();

    await expect(getReplacementPlace(ports).execute(fusee)).rejects.toEqual(
      new UseCaseError("MANAGER_REPLACE_NOT_ALLOWED"),
    );
  });

  it("lists the invitations received", async () => {
    const invitation: ReplacementInvitation = {
      id: "invitation-1",
      leagueId: "gazelles",
      leagueName: "Les Gazelles",
      leaving: { pseudo: "Fusée_42", outfit },
      leavingIsOwner: false,
      numbers,
      expiresAt: "2026-12-25T09:30:00.000Z",
      takesOverAt: null,
    };
    const { ports } = repository({ received: async () => [invitation] });

    expect(await listReplacementInvitations(ports).execute()).toEqual([invitation]);
  });

  it("refuses a withdrawal without the right on the invitation", async () => {
    const { ports } = repository({ cancel: async () => "not_allowed" });

    await expect(
      cancelReplacement(ports).execute({ invitationId: "invitation-1" }),
    ).rejects.toEqual(new UseCaseError("MANAGER_REPLACE_NOT_ALLOWED"));
  });
});

describe("the notice of a player the creator wants replaced (#2263)", () => {
  it("lists the creator's invitations the player may refuse", async () => {
    const notice: ReplacementNotice = {
      id: "invitation-2",
      leagueId: "gazelles",
      leagueName: "Les Gazelles",
      invitee: { pseudo: "Kenji du 400", outfit },
      noticeUntil: "2026-12-25T09:30:00.000Z",
    };
    const { ports } = repository({ notices: async () => [notice] });

    expect(await listReplacementNotices(ports).execute()).toEqual([notice]);
  });

  it("gives the places the player may hand over in a league", async () => {
    const { ports } = repository({ replaceable: async () => ["fusee", "me"] });

    expect(await listReplaceable(ports).execute({ leagueId: "gazelles" })).toEqual(
      new Set(["fusee", "me"]),
    );
  });
});
