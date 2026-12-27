import { describe, expect, it, vi } from "vitest";

import { UseCaseError } from "@/application/errors";
import { createInMemoryAdminPushStore } from "./index";

import { cancelPush, recordPushOpen, schedulePush, sendPushNow } from "@/application/admin-push";

const input = {
  title: "Finale",
  message: "Ce soir",
  link: "/communaute",
  target: { kind: "all" as const },
  test: false,
};

describe("the free push of the admin", () => {
  it("refuses a second free send the same day, a test being free", async () => {
    const push = createInMemoryAdminPushStore().as({ admin: true });
    await schedulePush({ push }).execute({ ...input, test: true });
    await schedulePush({ push }).execute(input);
    await expect(schedulePush({ push }).execute(input)).rejects.toMatchObject({
      code: "PUSH_LIMIT",
    });
  });

  it("frees the daily send once the send is cancelled, and cancels only once", async () => {
    const push = createInMemoryAdminPushStore().as({ admin: true });
    const id = await schedulePush({ push }).execute(input);
    await cancelPush({ push }).execute(id);
    await expect(cancelPush({ push }).execute(id)).rejects.toMatchObject({ code: "PUSH_TOO_LATE" });
    await expect(sendPushNow({ push }).execute(id)).rejects.toMatchObject({
      code: "PUSH_TOO_LATE",
    });
    await expect(schedulePush({ push }).execute(input)).resolves.toBeTypeOf("string");
  });

  it("rejects an invalid text before reaching the port, and a player who is not an admin", async () => {
    const store = createInMemoryAdminPushStore();
    await expect(
      schedulePush({ push: store.as({ admin: true }) }).execute({ ...input, title: "" }),
    ).rejects.toMatchObject({ code: "PUSH_INVALID" });
    await expect(schedulePush({ push: store.as() }).execute(input)).rejects.toBeInstanceOf(
      UseCaseError,
    );
  });
});

describe("the opening of a free push (#2106)", () => {
  it("adds one to the openings of the send, once per device", async () => {
    const store = createInMemoryAdminPushStore();
    const push = store.as({ admin: true });
    const id = await schedulePush({ push }).execute({ ...input, test: true });
    const token = store.giveToken(id);
    await recordPushOpen({ opens: store.opens }).execute(token);
    await recordPushOpen({ opens: store.opens }).execute(token);
    expect(await push.history(1)).toMatchObject([{ id, opened: 1 }]);
  });

  it("never asks the database about something that is not a token", async () => {
    const record = vi.fn(async () => {});
    for (const text of ["", "abc", "z".repeat(64), "a".repeat(65), `${"a".repeat(64)}\n`])
      await recordPushOpen({ opens: { record } }).execute(text);
    expect(record).not.toHaveBeenCalled();
  });
});
