import { describe, expect, it } from "vitest";

import type { AdminLogRepository, UndoOutcome } from "./list-admin-actions";
import { undoAdminAction } from "./undo-admin-action";

function logWith(outcome: UndoOutcome) {
  const undone: string[] = [];
  const log: AdminLogRepository = {
    list: async () => [],
    undo: async (id) => {
      undone.push(id);
      return outcome;
    },
  };
  return { log, undone };
}

describe("undoAdminAction", () => {
  it("asks the log to undo the line and says how it went", async () => {
    // Given a reversible line
    const { log, undone } = logWith("undone");

    // When the admin undoes it
    const outcome = await undoAdminAction({ log }).execute({ id: "line-1" });

    // Then the log undoes that line
    expect(outcome).toBe("undone");
    expect(undone).toEqual(["line-1"]);
  });

  it("passes on why a line cannot be undone", async () => {
    const { log } = logWith("changed");

    expect(await undoAdminAction({ log }).execute({ id: "line-1" })).toBe("changed");
  });

  it("does not ask the log about an empty id", async () => {
    const { log, undone } = logWith("undone");

    expect(await undoAdminAction({ log }).execute({ id: "  " })).toBe("unknown");
    expect(undone).toEqual([]);
  });
});
