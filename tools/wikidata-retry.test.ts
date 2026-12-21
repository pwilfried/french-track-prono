import { describe, expect, it, vi } from "vitest";

import { UseCaseError } from "@/application/errors";

import { RETRY_DELAY_MS, runWithLaterRetry } from "../scripts/wikidata/retry";

const unavailable = () => new UseCaseError("WIKIDATA_UNAVAILABLE", { cause: "HTTP 200" });

describe("runWithLaterRetry", () => {
  it("starts over once, after a long wait, when Wikidata is unavailable", async () => {
    const run = vi.fn().mockRejectedValueOnce(unavailable()).mockResolvedValueOnce("ok");
    const sleep = vi.fn().mockResolvedValue(undefined);
    expect(await runWithLaterRetry(run, { sleep })).toBe("ok");
    expect(run).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(RETRY_DELAY_MS);
    expect(RETRY_DELAY_MS).toBeGreaterThanOrEqual(30 * 60 * 1000);
  });

  it("gives up after the second failure", async () => {
    const run = vi.fn().mockRejectedValue(unavailable());
    await expect(runWithLaterRetry(run, { sleep: async () => {} })).rejects.toMatchObject({
      code: "WIKIDATA_UNAVAILABLE",
    });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("does not start over on another failure", async () => {
    const run = vi.fn().mockRejectedValue(new UseCaseError("WIKIDATA_TIMEOUT", { cause: "x" }));
    const sleep = vi.fn();
    await expect(runWithLaterRetry(run, { sleep })).rejects.toMatchObject({
      code: "WIKIDATA_TIMEOUT",
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
