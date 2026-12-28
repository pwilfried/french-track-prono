import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  forgetUnsavedMemory,
  INSTALL_MEMORY_KEY,
  markDone,
  refuse,
  takePodiumSheet,
} from "./install-offer";

// The storage attacks of the v0.75.1 break check that the app pushes back (#2862).

/** A browser storage that can be filled up (reads work, writes throw) or blocked altogether. */
function fakeStorage() {
  const items = new Map<string, string>();
  const storage = {
    full: false,
    blocked: false,
    getItem(key: string) {
      if (storage.blocked) throw new DOMException("denied", "SecurityError");
      return items.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (storage.blocked) throw new DOMException("denied", "SecurityError");
      if (storage.full) throw new DOMException("full", "QuotaExceededError");
      items.set(key, value);
    },
    clear: () => items.clear(),
  };
  return storage;
}

let local: ReturnType<typeof fakeStorage>;
let session: ReturnType<typeof fakeStorage>;
const saved = () => JSON.parse(local.getItem(INSTALL_MEMORY_KEY) ?? "null");

beforeEach(() => {
  forgetUnsavedMemory();
  local = fakeStorage();
  session = fakeStorage();
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("sessionStorage", session);
  vi.stubGlobal("navigator", { userAgent: "Chrome" });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
});

afterEach(() => vi.unstubAllGlobals());

describe("a full storage", () => {
  beforeEach(() => {
    local.full = true;
    session.full = true;
  });

  it("opens the podium sheet once, even when the storage is emptied during the visit", () => {
    expect(takePodiumSheet()).toBe(true);
    refuse();
    local.clear();
    session.clear();
    expect(takePodiumSheet()).toBe(false);
  });

  it("offers nothing more once the player said it is done", () => {
    markDone();
    expect(takePodiumSheet()).toBe(false);
  });

  it("saves every refusal it kept as soon as there is room again", () => {
    takePodiumSheet();
    refuse();
    expect(saved()).toBeNull();
    local.full = false;
    refuse();
    expect(saved()).toMatchObject({ refusals: 2, podiumSheetShown: true, done: false });
  });

  it("keeps what was saved before it filled up", () => {
    local.full = false;
    refuse();
    local.full = true;
    refuse();
    local.full = false;
    markDone();
    expect(saved()).toMatchObject({ refusals: 2, done: true });
  });
});

describe("a full storage freed while another tab is open", () => {
  /** A second copy of the module on the same storage, as another tab would have. */
  async function otherTab() {
    vi.resetModules();
    return await import("./install-offer");
  }

  it("keeps « C'est déjà fait » saved by the other tab when this one saves its refusal", async () => {
    local.full = true;
    expect(takePodiumSheet()).toBe(true);
    local.full = false;
    (await otherTab()).markDone();
    refuse();
    expect(saved()).toMatchObject({ done: true, refusals: 1, podiumSheetShown: true });
  });

  it("adds the refusal the other tab saved to the one this tab kept", async () => {
    local.full = true;
    refuse();
    local.full = false;
    (await otherTab()).refuse();
    refuse();
    expect(saved().refusals).toBe(3);
  });

  it("counts each refusal once when the storage fills up again after the other tab saved", async () => {
    local.full = true;
    refuse();
    local.full = false;
    (await otherTab()).refuse();
    local.full = true;
    refuse();
    takePodiumSheet();
    local.full = false;
    markDone();
    expect(saved().refusals).toBe(3);
  });

  it("keeps a date for its refusal when the saved one was edited by hand", () => {
    local.setItem(INSTALL_MEMORY_KEY, '{"refusedAt":"yesterday"}');
    local.full = true;
    refuse();
    local.full = false;
    markDone();
    expect(saved().refusedAt).toEqual(expect.any(Number));
  });

  it("offers nothing more once the other tab said it is done", async () => {
    local.full = true;
    refuse();
    local.full = false;
    (await otherTab()).markDone();
    // The podium sheet was never shown here: only « C'est déjà fait » can hold it back.
    expect(takePodiumSheet()).toBe(false);
  });

  // The attacks of the v0.75.3 break check that the app pushes back (#2874).
  it("saves « C'est déjà fait » kept by this tab over a refusal saved by the other", async () => {
    local.full = true;
    markDone();
    local.full = false;
    (await otherTab()).refuse();
    expect(saved().done).toBe(false);
    refuse();
    expect(saved().done).toBe(true);
  });

  it("keeps what each tab knows when neither could save", async () => {
    const other = await otherTab();
    local.full = true;
    expect(takePodiumSheet()).toBe(true);
    other.markDone();
    local.full = false;
    refuse();
    other.refuse();
    expect(saved()).toMatchObject({ done: true, podiumSheetShown: true });
    session.clear();
    expect(takePodiumSheet()).toBe(false);
  });

  it("does not open the podium sheet that the other tab already showed", async () => {
    local.full = true;
    refuse();
    local.full = false;
    expect((await otherTab()).takePodiumSheet()).toBe(true);
    session.clear();
    expect(takePodiumSheet()).toBe(false);
  });

  it.each([
    { kept: "2026-12-01", savedByOther: "2026-12-10" },
    { kept: "2026-12-10", savedByOther: "2026-12-01" },
  ])(
    "waits from the latest refusal: kept on $kept, saved by the other tab on $savedByOther",
    async ({ kept, savedByOther }) => {
      const now = vi.spyOn(Date, "now");
      now.mockReturnValue(Date.parse(kept));
      local.full = true;
      refuse();
      local.full = false;
      now.mockReturnValue(Date.parse(savedByOther));
      (await otherTab()).refuse();
      expect(takePodiumSheet()).toBe(true);
      now.mockRestore();
      expect(saved().refusedAt).toBe(Date.parse("2026-12-10"));
    },
  );
});

describe("a blocked storage", () => {
  it("offers nothing, and no button fails", () => {
    local.blocked = true;
    session.blocked = true;
    expect(takePodiumSheet()).toBe(false);
    expect(refuse).not.toThrow();
    expect(markDone).not.toThrow();
    expect(takePodiumSheet()).toBe(false);
  });

  it("does not loop when only the memory of the visit is refused", () => {
    session.full = true;
    expect(takePodiumSheet()).toBe(true);
    expect(takePodiumSheet()).toBe(false);
  });
});

describe("a storage that works", () => {
  it("saves the refusal and its date, and opens the podium sheet once", () => {
    expect(takePodiumSheet()).toBe(true);
    refuse();
    expect(saved()).toEqual({
      done: false,
      refusals: 1,
      refusedAt: expect.any(Number),
      podiumSheetShown: true,
    });
    session.clear();
    expect(takePodiumSheet()).toBe(false);
  });

  it("never forgets « C'est déjà fait »", () => {
    markDone();
    refuse();
    session.clear();
    expect(saved().done).toBe(true);
    expect(takePodiumSheet()).toBe(false);
  });
});
