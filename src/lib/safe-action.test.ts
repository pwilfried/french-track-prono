import { afterEach, describe, expect, it, vi } from "vitest";

import { sendSafely } from "./safe-action";

const failing = (error: unknown) => async (): Promise<{ saved: true }> => {
  throw error;
};

describe("sendSafely (#2959)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("gives the answer of the server back", async () => {
    expect(await sendSafely(async () => ({ saved: true }))).toEqual({ saved: true });
  });

  it("says the connection was lost when the request fails on the way", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    expect(await sendSafely(failing(new TypeError("Failed to fetch")))).toEqual({
      error: "CONNECTION_LOST",
    });
  });

  it("says nothing was sent when the phone was offline before sending", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(await sendSafely(failing(new TypeError("Load failed")))).toEqual({ error: "OFFLINE" });
  });

  it("does not claim that nothing was sent when the phone goes offline while sending", async () => {
    const phone = { onLine: true };
    vi.stubGlobal("navigator", phone);
    const cut = async () => {
      phone.onLine = false;
      throw new TypeError("network error");
    };
    expect(await sendSafely(cut)).toEqual({ error: "CONNECTION_LOST" });
  });

  it("lets a redirect, a new version and an error of the server through", async () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/" });
    const oldPage = Object.assign(new Error("not found"), { name: "UnrecognizedActionError" });
    const crash = Object.assign(new Error("An error occurred"), { digest: "123" });
    for (const error of [redirect, oldPage, crash]) {
      await expect(sendSafely(failing(error))).rejects.toBe(error);
    }
  });
});
