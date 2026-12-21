import { describe, expect, it } from "vitest";

import { UseCaseError } from "@/application/errors";
import { createInMemoryAdminPushStore } from "./index";

import { cancelPush, schedulePush, sendPushNow } from "@/application/admin-push";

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
