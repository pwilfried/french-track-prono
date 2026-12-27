import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  PUSH_TIMEOUT_MS,
  notificationOf,
  programNotificationOf,
  sendDue,
  sendTest,
  testNotifications,
} from "./push.mjs";

const devices12 = [
  { endpoint: "https://push.example.test/1", p256dh: "k1", auth: "a1" },
  { endpoint: "https://push.example.test/2", p256dh: "k2", auth: "a2" },
];
const final = (slug: string, discipline: string, gender: string, lock_at: string) => ({
  slug,
  discipline,
  gender,
  lock_at,
});
const reminder = {
  user_id: "u1",
  kind: "forgotten",
  evening: "2026-11-11",
  payload: { events: [final("100m-f", "100 m", "F", "2026-11-11T20:10:00Z")] },
  devices: devices12,
};
const result = {
  user_id: "u2",
  kind: "recap",
  evening: "2026-11-11",
  payload: {
    points: 9,
    finals: 2,
    rank: 4,
    players: 120,
    competition_slug: "meeting-paris",
    competition_name: "Meeting de Paris",
  },
  devices: [{ endpoint: "https://push.example.test/3", p256dh: "k3", auth: "a3" }],
};

const manager = {
  user_id: "u3",
  evening: "2026-11-11",
  devices: [{ endpoint: "https://push.example.test/4", p256dh: "k4", auth: "a4" }],
};

const program = {
  user_id: "u1",
  competition_slug: "meeting-paris-2027",
  competition_name: "Meeting de Paris",
  devices: devices12,
};

type ProgramSent = { user_id: string; competition_slug: string };

function fakeDatabase(due: unknown[], programs: ProgramSent[] = []) {
  const calls = {
    marked: [] as unknown[],
    programsMarked: [] as ProgramSent[],
    forgotten: [] as string[],
  };
  const isMarked = (p: ProgramSent) =>
    calls.programsMarked.some(
      (m) => m.user_id === p.user_id && m.competition_slug === p.competition_slug,
    );
  return {
    calls,
    due: async () => due,
    markSent: async (sent: unknown[]) => void calls.marked.push(...sent),
    // An alert marked sent is no longer due, as with private.program_mark_sent().
    programDue: async () => programs.filter((p) => !isMarked(p)),
    markProgramSent: async (marked: ProgramSent[]) => void calls.programsMarked.push(...marked),
    forget: async (endpoints: string[]) => void calls.forgotten.push(...endpoints),
  };
}

describe("push notifications", () => {
  it("marks a Manager reminder sent with what it is about, short-lived when it expires", async () => {
    const due = {
      ...manager,
      kind: "lineup",
      ref: "l1:c1",
      payload: {
        league_id: "l1",
        league_name: "Les Lièvres",
        competition_slug: "meeting-paris",
        competition_name: "Meeting de Paris",
        lock_at: "2026-11-11T18:45:00Z",
      },
    };
    const database = fakeDatabase([due]);
    const ttls: number[] = [];
    await sendDue(database, async (_device: unknown, _payload: string, options: { TTL: number }) => {
      ttls.push(options.TTL);
    });
    expect(ttls).toEqual([900]);
    expect(database.calls.marked).toEqual([
      { user_id: "u3", kind: "lineup", evening: "2026-11-11", ref: "l1:c1" },
    ]);
  });

  it("sends each due notification to every device and marks it sent", async () => {
    const database = fakeDatabase([reminder, result]);
    const pushed: string[] = [];
    const report = await sendDue(database, async (device: { endpoint: string }) => {
      pushed.push(device.endpoint);
    });
    expect(pushed).toEqual([
      "https://push.example.test/1",
      "https://push.example.test/2",
      "https://push.example.test/3",
    ]);
    expect(database.calls.marked).toEqual([
      { user_id: "u1", kind: "forgotten", evening: "2026-11-11", ref: "" },
      { user_id: "u2", kind: "recap", evening: "2026-11-11", ref: "" },
    ]);
    expect(report).toEqual({ sent: 2, forgotten: 0, failed: 0, failures: [] });
  });

  it("forgets a device the push service no longer knows and counts other failures", async () => {
    const database = fakeDatabase([reminder]);
    const report = await sendDue(database, async (device: { endpoint: string }) => {
      if (device.endpoint.endsWith("/1")) throw Object.assign(new Error("gone"), { statusCode: 410 });
      throw Object.assign(new Error("boom"), { statusCode: 500 });
    });
    expect(database.calls.forgotten).toEqual(["https://push.example.test/1"]);
    expect(report).toEqual({
      sent: 1,
      forgotten: 1,
      failed: 1,
      failures: [{ kind: "forgotten", status: 500, count: 1 }],
    });
  });

  it("groups the failures by kind and HTTP status, a network error having none", async () => {
    const database = fakeDatabase([reminder, result]);
    const report = await sendDue(database, async (device: { endpoint: string }) => {
      if (device.endpoint.endsWith("/3")) throw new Error("offline");
      throw Object.assign(new Error("boom"), { statusCode: 500 });
    });
    expect(report.failed).toBe(3);
    expect(report.failures).toEqual([
      { kind: "forgotten", status: 500, count: 2 },
      { kind: "recap", status: "network", count: 1 },
    ]);
  });

  it("gives up on a device that never answers and moves on to the next one", async () => {
    vi.useFakeTimers();
    try {
      const database = fakeDatabase([reminder]);
      const asked: string[] = [];
      const run = sendDue(database, (device: { endpoint: string }) => {
        asked.push(device.endpoint);
        return device.endpoint.endsWith("/1") ? new Promise(() => undefined) : Promise.resolve();
      });
      await vi.advanceTimersByTimeAsync(PUSH_TIMEOUT_MS);
      const report = await run;
      expect(asked).toHaveLength(2);
      expect(report.sent).toBe(1);
      expect(report.failures).toEqual([{ kind: "forgotten", status: "timeout", count: 1 }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("notifies each subscriber once when the programme of a competition is published", async () => {
    const other = {
      ...program,
      user_id: "u2",
      devices: [{ endpoint: "https://push.example.test/3", p256dh: "k3", auth: "a3" }],
    };
    const database = fakeDatabase([], [program, other]);
    const pushed: { endpoint: string; payload: string; ttl: number }[] = [];
    const push = async (device: { endpoint: string }, payload: string, options: { TTL: number }) =>
      void pushed.push({ endpoint: device.endpoint, payload, ttl: options.TTL });

    const report = await sendDue(database, push);
    expect(pushed.map((p) => p.endpoint)).toEqual([
      "https://push.example.test/1",
      "https://push.example.test/2",
      "https://push.example.test/3",
    ]);
    expect(JSON.parse(pushed[0]!.payload)).toEqual(programNotificationOf(program));
    expect(pushed[0]!.ttl).toBe(24 * 3600);
    expect(database.calls.programsMarked).toEqual([
      { user_id: "u1", competition_slug: "meeting-paris-2027" },
      { user_id: "u2", competition_slug: "meeting-paris-2027" },
    ]);
    expect(report).toEqual({ sent: 2, forgotten: 0, failed: 0, failures: [] });

    const again = await sendDue(database, push);
    expect(pushed).toHaveLength(3);
    expect(again.sent).toBe(0);
  });

  it("does not touch the database when nothing is due", async () => {
    const database = fakeDatabase([]);
    const report = await sendDue(database, async () => {});
    expect(database.calls.marked).toEqual([]);
    expect(database.calls.programsMarked).toEqual([]);
    expect(report).toEqual({ sent: 0, forgotten: 0, failed: 0, failures: [] });
  });
});

describe("sendTest", () => {
  it("sends one test notification to every device of the account and counts them", async () => {
    const sent: { endpoint: string; payload: { title: string; url: string; tag: string } }[] = [];
    const report = await sendTest(devices12, async (device, payload) => {
      sent.push({ endpoint: device.endpoint, payload: JSON.parse(payload) });
    });
    expect(report).toEqual({ sent: 2, forgotten: [], failed: 0 });
    const first = sent.filter((s) => s.endpoint === devices12[0].endpoint);
    expect(first).toHaveLength(33);
    expect(first.at(-1)!.payload).toMatchObject({ title: "Test réussi", url: "/" });
    expect(new Set(first.map((s) => s.payload.tag)).size).toBe(33);
  });

  it("lists the devices that unsubscribed and counts the other failures", async () => {
    const report = await sendTest(devices12, async (device) => {
      throw Object.assign(new Error("gone"), {
        statusCode: device.endpoint.endsWith("1") ? 410 : 500,
      });
    });
    expect(report).toEqual({ sent: 0, forgotten: ["https://push.example.test/1"], failed: 1 });
  });
});

describe("testNotifications", () => {
  it("gives one example of every case, trash talk and mercato reveal included, each with its own tag", () => {
    const now = new Date("2026-11-16T18:00:00Z").getTime();
    const samples = testNotifications(now);
    expect(samples).toHaveLength(33);
    expect(new Set(samples.map((n) => n.tag)).size).toBe(33);
    expect(samples.map((n) => `${n.title} | ${n.body}`)).toMatchSnapshot();
  });
});

/** Every page of `src/app` as a path pattern: `[id]` one segment, `[[...round]]` any rest. */
function appRoutes(): RegExp[] {
  const app = join(process.cwd(), "src", "app");
  const pages = readdirSync(app, { recursive: true, encoding: "utf8" }).filter(
    (file) => file === "page.tsx" || file.endsWith(`${sep}page.tsx`),
  );
  return pages.map((file) => {
    const segments = relative(".", file)
      .split(sep)
      .slice(0, -1)
      .filter((segment) => !/^\(.*\)$/.test(segment));
    const pattern = segments
      .map((segment) =>
        segment.startsWith("[[...")
          ? "(?:/[^/]+)*"
          : segment.startsWith("[...")
            ? "(?:/[^/]+)+"
            : segment.startsWith("[")
              ? "/[^/]+"
              : `/${segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
      )
      .join("");
    return new RegExp(`^${pattern || "/"}$`);
  });
}

describe("notification links", () => {
  const now = new Date("2026-11-16T18:00:00Z").getTime();
  const routes = appRoutes();
  const mine = {
    league_id: "8a5d7c1e-0000-4000-8000-000000000001",
    league_name: "Les Lièvres",
    round: 2,
    home_id: "8a5d7c1e-0000-4000-8000-000000000002",
    competition_slug: "meeting été/2026",
    mercato_round: 1,
  };
  const samples = [...testNotifications(now), ...testNotifications(now, mine)];

  it("opens a page of the app for every notification, Manager ones included", () => {
    expect(routes.length).toBeGreaterThan(10);
    for (const { url } of samples) {
      const path = url.split("?")[0];
      expect(
        routes.some((route) => route.test(path)),
        url,
      ).toBe(true);
    }
  });

  it("encodes every segment of a link, the competition of a scout included", () => {
    for (const { url } of samples) {
      for (const segment of url.split("?")[0].split("/")) {
        expect(encodeURIComponent(decodeURIComponent(segment)), url).toBe(segment);
      }
    }
    const scout = notificationOf({
      kind: "scout",
      evening: "2026-11-16",
      ref: "scout",
      payload: { ...mine, pseudo: "Gazelle", lock_at: "2026-11-16T19:30:00Z" },
    });
    expect(scout.url).toBe(`/manager/${mine.league_id}/alignement/meeting%20%C3%A9t%C3%A9%2F2026`);
  });

  it("links the Manager examples to the account's league, never to an invented one", () => {
    const manager = (list: { url: string }[]) => list.filter((n) => n.url.startsWith("/manager"));
    expect(manager(testNotifications(now)).every((n) => n.url === "/manager")).toBe(true);
    const real = manager(testNotifications(now, mine)).map((n) => n.url);
    expect(real).toContain(`/manager/${mine.league_id}/catalogue`);
    expect(real).toContain(`/manager/${mine.league_id}/confrontation/2/${mine.home_id}`);
    expect(real).toContain(`/manager/${mine.league_id}/tour/1`);
    const bare = { ...mine, round: null, home_id: null, competition_slug: null, mercato_round: null };
    const fallback = manager(testNotifications(now, bare)).map((n) => n.url);
    expect(new Set(fallback)).toEqual(
      new Set([`/manager/${mine.league_id}/catalogue`, `/manager/${mine.league_id}`]),
    );
  });
});

describe("the free notification of the admin (#1330)", () => {
  it("shows the admin's own text and opens the chosen page", () => {
    const due = {
      kind: "admin_push",
      evening: "2026-12-21",
      ref: "push:1",
      payload: { title: "Finale ce soir", message: "Pronos avant 21 h", link: "/competitions" },
    };
    expect(notificationOf(due)).toMatchObject({
      title: "Finale ce soir",
      body: "Pronos avant 21 h",
      url: "/competitions",
      tag: "admin_push-push:1",
    });
  });

  // #2107: the run's `failed` is what the Edge Function writes in job_runs, which the « Santé de
  // l'app » block reads (« Notifications » line): a free send is counted like any other.
  it("counts the devices that refuse a free send in the run's failures, like any notification", async () => {
    const adminPush = {
      user_id: "u9",
      kind: "admin_push",
      evening: "2026-12-21",
      ref: "push:1",
      payload: { title: "Finale ce soir", message: "Pronos avant 21 h", link: "/competitions" },
      devices: devices12,
    };
    const marked: { ref: string; failed: number }[] = [];
    const database = {
      ...fakeDatabase([reminder, adminPush]),
      markAdminPushFailed: async (failed: { ref: string; failed: number }[]) =>
        void marked.push(...failed),
    };
    const report = await sendDue(database, async () => {
      throw Object.assign(new Error("boom"), { statusCode: 500 });
    });
    expect(report.failed).toBe(4);
    expect(report.failures).toEqual([
      { kind: "forgotten", status: 500, count: 2 },
      { kind: "admin_push", status: 500, count: 2 },
    ]);
    expect(marked).toEqual([{ ref: "push:1", failed: 2 }]);
  });
});

// #2106: a random token per device, kept as a hash only, tells how many opened a free send.
describe("the openings of a free send", () => {
  const adminPush = {
    user_id: "u9",
    kind: "admin_push",
    evening: "2026-12-21",
    ref: "push:1",
    payload: { title: "Finale ce soir", message: "Pronos avant 21 h", link: "/competitions" },
    devices: devices12,
  };
  type Saved = { ref: string; hash: string };

  it("gives each device its own token, known to the database by its hash before the send", async () => {
    const steps: string[] = [];
    let saved: Saved[] = [];
    const database = {
      ...fakeDatabase([reminder, adminPush]),
      saveOpenTokens: async (tokens: Saved[]) => {
        steps.push("saved");
        saved = tokens;
      },
    };
    const payloads: { title: string; open?: string }[] = [];
    await sendDue(database, async (_device: unknown, payload: string) => {
      steps.push("sent");
      payloads.push(JSON.parse(payload));
    });
    expect(steps).toEqual(["saved", "sent", "sent", "sent", "sent"]);
    const tokens = payloads.filter((p) => p.title === "Finale ce soir").map((p) => p.open ?? "");
    expect(new Set(tokens).size).toBe(2);
    for (const token of tokens) expect(token).toMatch(/^[0-9a-f]{64}$/);
    // The other notifications are not counted.
    expect(payloads.filter((p) => p.open)).toHaveLength(2);
    // Nothing but the send and the hash, in an order that says nothing of the devices.
    const hashes = tokens.map((t) => createHash("sha256").update(t).digest("hex")).sort();
    expect(saved).toEqual(hashes.map((hash) => ({ ref: "push:1", hash })));
  });

  it("sends the notification without a token when the tokens cannot be kept", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const database = {
      ...fakeDatabase([adminPush]),
      saveOpenTokens: async () => {
        throw new Error("database away");
      },
    };
    const payloads: { open?: string }[] = [];
    const report = await sendDue(database, async (_device: unknown, payload: string) => {
      payloads.push(JSON.parse(payload));
    });
    expect(report).toMatchObject({ sent: 1, failed: 0 });
    expect(payloads).toHaveLength(2);
    expect(payloads.some((p) => p.open)).toBe(false);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
