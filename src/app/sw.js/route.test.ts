import { describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const ORIGIN = "https://app.example.test";

// Runs the served service worker against a fake `self`, then touches a notification for `url`.
async function touchNotification(url: unknown): Promise<string> {
  const source = await GET().text();
  const listeners: Record<string, (event: unknown) => void> = {};
  const openWindow = vi.fn(async () => null);
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners[type] = listener;
    },
    clients: { matchAll: async () => [], openWindow },
    registration: { getNotifications: async () => [] },
    navigator: {},
  };
  new Function("self", "caches", "fetch", source)(self, {}, fetch);
  const pending: Promise<unknown>[] = [];
  listeners.notificationclick({
    notification: { close: () => {}, data: { url } },
    waitUntil: (promise: Promise<unknown>) => pending.push(promise),
  });
  await Promise.all(pending);
  const calls = openWindow.mock.calls as unknown as string[][];
  return calls[0][0];
}

describe("service worker notification click", () => {
  it("opens a page of the app", async () => {
    expect(await touchNotification("/competitions/abc")).toBe(`${ORIGIN}/competitions/abc`);
  });

  it("opens the home page for a link that resolves to another site", async () => {
    expect(await touchNotification("/\\evil.test")).toBe(`${ORIGIN}/`);
    expect(await touchNotification("//evil.test/x")).toBe(`${ORIGIN}/`);
    expect(await touchNotification("https://evil.test/")).toBe(`${ORIGIN}/`);
    expect(await touchNotification(42)).toBe(`${ORIGIN}/`);
  });
});
