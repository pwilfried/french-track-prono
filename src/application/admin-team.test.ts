import { describe, expect, it } from "vitest";

import {
  addAdmin,
  listAdminTeam,
  removeAdmin,
  type AdminTeamRepository,
  type TeamMember,
} from "./admin-team";
import { UseCaseError, type ErrorCode } from "./errors";

const member = (pseudo: string, role: TeamMember["role"], secondFactor: boolean): TeamMember => ({
  id: pseudo.toLowerCase(),
  pseudo,
  bib: { number: 7, color: "blue" },
  role,
  lastSignInAt: null,
  secondFactor,
});

/** The port as the owner sees it: records each call; `refuse` makes the next one fail. */
function teamOf(members: TeamMember[]) {
  const calls: string[] = [];
  let refusal: ErrorCode | null = null;
  const refuse = () => {
    if (refusal) throw new UseCaseError(refusal);
  };
  const team: AdminTeamRepository = {
    list: async () => members,
    add: async (pseudo) => {
      refuse();
      calls.push(`add ${pseudo}`);
    },
    remove: async (userId) => {
      refuse();
      calls.push(`remove ${userId}`);
    },
  };
  return { team, calls, refuseWith: (code: ErrorCode) => (refusal = code) };
}

async function codeOf(run: Promise<unknown>) {
  try {
    await run;
  } catch (error) {
    if (error instanceof UseCaseError) return error.code;
    throw error;
  }
  return null;
}

describe("admin team", () => {
  it("shows the owner first, then the admins by pseudo", async () => {
    // Given two admins and the owner, in no order
    const { team } = teamOf([
      member("Zoe", "admin", true),
      member("Patron", "owner", true),
      member("adjoint", "admin", false),
    ]);

    // When an admin opens the team page
    const members = await listAdminTeam({ team }).execute();

    // Then the owner comes first, then the admins in alphabetical order
    expect(members.map((m) => m.pseudo)).toEqual(["Patron", "adjoint", "Zoe"]);
  });

  it("adds a player by their pseudo, trimmed, once the owner confirmed", async () => {
    // Given the owner's team
    const { team, calls } = teamOf([member("Patron", "owner", true)]);

    // When the owner types a pseudo with spaces around and ticks the confirmation
    await addAdmin({ team }).execute({ pseudo: "  Fan2Sprint ", confirmed: true });

    // Then the team is asked to add that pseudo
    expect(calls).toEqual(["add Fan2Sprint"]);
  });

  it("asks nothing of the team without the confirmation, or with an empty or too long pseudo", async () => {
    const { team, calls } = teamOf([]);

    expect(await codeOf(addAdmin({ team }).execute({ pseudo: "Fan", confirmed: false }))).toBe(
      "ADMIN_CONFIRM_REQUIRED",
    );
    expect(await codeOf(addAdmin({ team }).execute({ pseudo: "  ", confirmed: true }))).toBe(
      "PSEUDO_INVALID",
    );
    expect(
      await codeOf(addAdmin({ team }).execute({ pseudo: "x".repeat(25), confirmed: true })),
    ).toBe("PSEUDO_INVALID");
    expect(calls).toEqual([]);
  });

  it("passes on why the team refused", async () => {
    // Given an admin who is not the owner
    const { team, refuseWith } = teamOf([]);
    refuseWith("NOT_OWNER");

    // When they try to add a player or remove an admin
    const added = await codeOf(addAdmin({ team }).execute({ pseudo: "Fan", confirmed: true }));
    const removed = await codeOf(removeAdmin({ team }).execute({ userId: "zoe" }));

    // Then both are refused, with the reason
    expect([added, removed]).toEqual(["NOT_OWNER", "NOT_OWNER"]);
  });

  it("removes an admin by id, and asks nothing for an empty id", async () => {
    const { team, calls } = teamOf([]);

    await removeAdmin({ team }).execute({ userId: "zoe" });
    expect(await codeOf(removeAdmin({ team }).execute({ userId: " " }))).toBe("ADMIN_UNKNOWN");

    expect(calls).toEqual(["remove zoe"]);
  });
});
