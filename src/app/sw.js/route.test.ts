import { describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const ORIGIN = "https://app.example.test";

type Listener = (event: unknown) => void;

/** Runs the served service worker against a fake `self` and `fetch`. */
async function startWorker(fetcher: unknown = fetch) {
  const source = await GET().text();
  const listeners: Record<string, Listener> = {};
  const openWindow = vi.fn<(url: string) => Promise<null>>(async () => null);
  const showNotification = vi.fn<(title: string, options: { data: unknown }) => Promise<void>>(
    async () => {},
  );
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: Listener) => {
      listeners[type] = listener;
    },
    clients: { matchAll: async () => [], openWindow },
    registration: { getNotifications: async () => [], showNotification },
    navigator: {},
  };
  new Function("self", "caches", "fetch", source)(self, {}, fetcher);
  /** Fires an event; resolves once everything it waits for is done. */
  const fire = (type: string, event: Record<string, unknown>) => {
    const pending: Promise<unknown>[] = [];
    listeners[type]({ ...event, waitUntil: (p: Promise<unknown>) => pending.push(p) });
    return Promise.all(pending);
  };
  const touch = (data: unknown) =>
    fire("notificationclick", { notification: { close: () => {}, data } });
  return { fire, touch, openWindow, showNotification };
}

async function touchNotification(url: unknown): Promise<string> {
  const worker = await startWorker();
  await worker.touch({ url });
  return worker.openWindow.mock.calls[0][0];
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

// #2106: the opening of a free send is reported with the token of the notification.
describe("service worker report of an opening", () => {
  it("keeps the token of the notification received, then sends it without any identity", async () => {
    const fetcher = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(null),
    );
    const worker = await startWorker(fetcher);
    await worker.fire("push", {
      data: { json: () => ({ title: "Finale", url: "/ligues", open: "abc" }) },
    });
    await worker.touch(worker.showNotification.mock.calls[0][1].data);
    expect(worker.openWindow).toHaveBeenCalledWith(`${ORIGIN}/ligues`);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0];
    // The token travels in the body: an address ends up in the logs.
    expect(url).toBe("/api/push-open");
    expect(init).toMatchObject({ method: "POST", body: "abc", credentials: "omit" });
  });

  it("reports nothing for a notification without a token", async () => {
    const fetcher = vi.fn();
    const worker = await startWorker(fetcher);
    await worker.touch({ url: "/ligues" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("opens the page without waiting for the report", async () => {
    const worker = await startWorker(() => new Promise(() => undefined));
    void worker.touch({ url: "/ligues", open: "abc" });
    await vi.waitFor(() => expect(worker.openWindow).toHaveBeenCalledWith(`${ORIGIN}/ligues`));
  });

  it("stays silent when the report fails", async () => {
    const worker = await startWorker(async () => {
      throw new TypeError("offline");
    });
    await expect(worker.touch({ url: "/ligues", open: "abc" })).resolves.toBeDefined();
    expect(worker.openWindow).toHaveBeenCalledOnce();
  });
});
