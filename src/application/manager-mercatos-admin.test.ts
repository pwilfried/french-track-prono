import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import type {
  AdminManagerLeague,
  ManagerLeagueModerationRepository,
} from "./manager-league-moderation";
import {
  listAdminMercatos,
  rerunManagerRound,
  type ManagerMercatoAdminRepository,
  type MercatoParticipantStatus,
  type RerunOutcome,
} from "./manager-mercatos-admin";

const NOW = new Date("2026-12-24T12:00:00.000Z");

const league = (id: string, state: AdminManagerLeague["state"]): AdminManagerLeague => ({
  id,
  name: `Ligue ${id}`,
  isPublic: false,
  owner: null,
  createdAt: NOW.toISOString(),
  memberCount: 3,
  competitions: [],
  state,
});

const leagues = (all: AdminManagerLeague[]) =>
  ({ list: async () => all }) as unknown as ManagerLeagueModerationRepository;

const mercatos = (
  statuses: Record<string, MercatoParticipantStatus[]>,
  rerun: RerunOutcome = { ok: true, closed: 1 },
): ManagerMercatoAdminRepository => ({
  statuses: async (id) => statuses[id] ?? [],
  rerun: async () => rerun,
});

describe("the mercatos in the back-office", () => {
  it("puts the stuck rounds first and counts who bid, never an amount", async () => {
    const all = [
      league("a", { kind: "mercato", round: 2, roundEndsAt: "2026-12-24T21:00:00.000Z" }),
      league("b", { kind: "mercato", round: 1, roundEndsAt: "2026-12-24T10:00:00.000Z" }),
      league("c", { kind: "season" }),
      league("d", { kind: "waiting" }),
    ];
    const result = await listAdminMercatos({
      leagues: leagues(all),
      mercatos: mercatos({ a: ["bid", "bid", "not_yet"], b: ["done", "not_yet", "bid"] }),
    }).execute({ now: NOW });
    expect(result.stuck.map((m) => [m.id, m.round, m.bidders])).toEqual([["b", 1, 1]]);
    expect(result.running.map((m) => [m.id, m.bidders])).toEqual([["a", 2]]);
    expect(result.season.map((l) => l.id)).toEqual(["c"]);
    expect(JSON.stringify(result)).not.toMatch(/amount/i);
  });

  it("refuses someone who is not an admin", async () => {
    await expect(
      listAdminMercatos({
        leagues: { list: async () => "not_admin" } as unknown as ManagerLeagueModerationRepository,
        mercatos: mercatos({}),
      }).execute({ now: NOW }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});

describe("rerunning the closing of a round", () => {
  it("returns how many rounds it closed", async () => {
    expect(await rerunManagerRound({ mercatos: mercatos({}) }).execute({ leagueId: "a" })).toBe(1);
  });

  it("passes on the database code of a failure, not its text", async () => {
    const failed = mercatos({}, { ok: false, reason: "failed", code: "40001" });
    await expect(
      rerunManagerRound({ mercatos: failed }).execute({ leagueId: "a" }),
    ).rejects.toMatchObject({
      code: "MERCATO_RERUN_FAILED",
      cause: "40001",
    });
  });

  it("tells an unknown league from a refused session", async () => {
    const unknown = mercatos({}, { ok: false, reason: "unknown" });
    await expect(
      rerunManagerRound({ mercatos: unknown }).execute({ leagueId: "a" }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
    const refused = mercatos({}, { ok: false, reason: "not_admin" });
    await expect(
      rerunManagerRound({ mercatos: refused }).execute({ leagueId: "a" }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});
