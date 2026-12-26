import { afterEach, describe, expect, it, vi } from "vitest";

const record = vi.hoisted(() => vi.fn());
vi.mock("@/infra", () => ({
  createPublicSupabaseClient: () => ({}),
  createSupabasePushOpenRepository: () => ({ record }),
}));

import { POST } from "./route";

const token = "a".repeat(64);
const report = (body: string) =>
  POST(new Request("https://app.example.test/api/push-open", { method: "POST", body }));

afterEach(() => record.mockReset());

describe("the report of an opened notification", () => {
  it("records the token received in the body", async () => {
    await report(token);
    expect(record).toHaveBeenCalledWith(token);
  });

  it("answers the same, empty, whether it counted, was malformed or failed", async () => {
    const counted = await report(token);
    const malformed = await report("not a token");
    record.mockRejectedValue(new Error("database away"));
    const failed = await report(token);
    for (const response of [counted, malformed, failed]) {
      expect(response.status).toBe(204);
      expect(await response.text()).toBe("");
    }
  });
});
