import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import {
  decideReport,
  getNextReport,
  type QueuedReport,
  type ReportQueueRepository,
} from "./report-queue";

const report: QueuedReport = {
  kind: "message",
  id: "r1",
  code: "rematch",
  league: "Les Foulées",
  moment: "streak",
  players: 2,
  lastAt: "2026-12-26T10:00:00.000Z",
  author: {
    id: "p1",
    pseudo: "Kiko",
    joinedAt: "2026-11-01T10:00:00.000Z",
    isAdmin: false,
    suspended: false,
    provisional: false,
    warnings: 0,
    suspensions: 0,
    lastSanctionAt: null,
  },
};

type Decided = Awaited<ReturnType<ReportQueueRepository["decide"]>>;

/** One report that waits; `answer` is what the database says to a decision. */
function world(answer: Decided = { line: "line-1", renamed: null }) {
  const decided: unknown[] = [];
  const reports: ReportQueueRepository = {
    next: async (authorId) =>
      authorId && authorId !== "p1" ? { left: 0, report: null } : { left: 1, report },
    async decide(...args) {
      decided.push(args);
      return answer;
    },
  };
  return { reports, decided };
}

describe("the admin handles the reports one after another", () => {
  it("reads the first report and how many wait, on every player or on one", async () => {
    const ports = world();
    expect(await getNextReport(ports).execute()).toEqual({ left: 1, report });
    expect(await getNextReport(ports).execute({ authorId: "p2" })).toEqual({
      left: 0,
      report: null,
    });
  });

  it("sanctions with the reason the author will read", async () => {
    // given a reported message
    const ports = world();
    // when the admin hides it and warns its author
    const done = await decideReport(ports).execute({
      kind: "message",
      id: "r1",
      decision: "warn",
      reason: " Message déplacé ",
    });
    // then the line of the Historique comes back, to undo it
    expect(done).toEqual({ line: "line-1", renamed: null });
    expect(ports.decided).toEqual([[{ kind: "message", id: "r1" }, "warn", "Message déplacé"]]);
  });

  it.each(["warn", "suspend"] as const)("refuses to %s without a reason", async (decision) => {
    const ports = world();
    await expect(
      decideReport(ports).execute({ kind: "message", id: "r1", decision, reason: " " }),
    ).rejects.toEqual(new UseCaseError("SANCTION_REASON_INVALID"));
    expect(ports.decided).toEqual([]);
  });

  it("gives no reason when nobody is sanctioned", async () => {
    const ports = world();
    await decideReport(ports).execute({
      kind: "message",
      id: "r1",
      decision: "dismiss",
      reason: "Message déplacé",
    });
    expect(ports.decided).toEqual([[{ kind: "message", id: "r1" }, "dismiss", null]]);
  });

  it.each([
    ["not_admin", "NOT_ADMIN"],
    ["already_handled", "REPORT_ALREADY_HANDLED"],
    ["already_suspended", "PLAYER_ALREADY_SUSPENDED"],
    ["already_replaced", "PSEUDO_ALREADY_REPLACED"],
    ["not_sanctionable", "PLAYER_UNKNOWN"],
  ] as const)("says why a decision is refused: %s", async (answer, code) => {
    await expect(
      decideReport(world(answer)).execute({
        kind: "message",
        id: "r1",
        decision: "warn",
        reason: "Motif",
      }),
    ).rejects.toEqual(new UseCaseError(code));
  });

  it("refuses to show the queue to a player who is not admin", async () => {
    const { reports } = world();
    await expect(
      getNextReport({ reports: { ...reports, next: async () => "not_admin" } }).execute(),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});
