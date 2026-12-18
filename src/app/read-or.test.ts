import { afterEach, describe, expect, it, vi } from "vitest";

import { UseCaseError } from "@/application/errors";

import { logReadFailure, readOr } from "./read-or";

describe("readOr", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns what the read gives when it succeeds", async () => {
    expect(await readOr("season", Promise.resolve(12), null)).toBe(12);
  });

  it("returns the fallback and logs the read and the code when a use case fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const value = await readOr(
      "badges",
      Promise.reject(new UseCaseError("RANKING_UNAVAILABLE")),
      null,
    );

    expect(value).toBeNull();
    expect(log).toHaveBeenCalledWith("read failed: badges RANKING_UNAVAILABLE");
  });

  it("logs the technical cause after the code when the adapter gives one (#1815)", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await readOr(
      "event",
      Promise.reject(new UseCaseError("EVENTS_UNAVAILABLE", { cause: "events 57014" })),
      null,
    );

    expect(log).toHaveBeenCalledWith("read failed: event EVENTS_UNAVAILABLE (events 57014)");
  });

  it("logs a failure the page handles itself, by its read and code", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    logReadFailure("event", new UseCaseError("EVENTS_UNAVAILABLE", { cause: "entries PGRST003" }));

    expect(log).toHaveBeenCalledWith("read failed: event EVENTS_UNAVAILABLE (entries PGRST003)");
  });

  it("lets any other error through", async () => {
    await expect(readOr("clubs", Promise.reject(new Error("boom")), [])).rejects.toThrow("boom");
  });
});
