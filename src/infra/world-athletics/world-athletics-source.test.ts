import { describe, expect, it } from "vitest";

import { WORLD_ATHLETICS_PAGE } from "@/domain/world-athletics-page.fixture";

import { robotsAllows } from "./robots";
import {
  createWorldAthleticsSource,
  WORLD_ATHLETICS_INTERVAL_MS,
  WORLD_ATHLETICS_RETRY_DELAYS_MS,
  WORLD_ATHLETICS_SITE,
  WORLD_ATHLETICS_USER_AGENT,
} from "./world-athletics-source";

const ROBOTS = [
  "User-agent: *",
  "Allow: /",
  "Disallow: /_libraries",
  "Disallow: /account",
  "Disallow: /*?q=",
  "Sitemap: https://www.worldathletics.org/en/sitemap-index.xml",
].join("\n");

/** A site that answers by path, recording each request and the clock when it was sent. */
function site(answers: Record<string, { status: number; body?: string }>) {
  let clock = 0;
  const sent: { url: string; at: number; agent: string | null }[] = [];
  const fetch = (async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    sent.push({ url, at: clock, agent: headers.get("User-Agent") });
    const path = url.replace(WORLD_ATHLETICS_SITE, "");
    const answer = answers[path] ?? { status: 404 };
    return new Response(answer.body ?? "", { status: answer.status });
  }) as typeof globalThis.fetch;
  return {
    sent,
    source: createWorldAthleticsSource({
      fetch,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    }),
  };
}

describe("createWorldAthleticsSource", () => {
  it("reads robots.txt first, then the bests page, 2 s apart, with the project's User-Agent", async () => {
    const { source, sent } = site({
      "/robots.txt": { status: 200, body: ROBOTS },
      "/en/athletes/_-14000001/bests": { status: 200, body: WORLD_ATHLETICS_PAGE },
    });

    const page = await source.readPage("14000001");
    await source.readPage("14000001");

    expect(page).toMatchObject({ id: "14000001", name: "Inès FICTIVE", countryCode: "FRA" });
    expect(sent.map((s) => s.url.replace(WORLD_ATHLETICS_SITE, ""))).toEqual([
      "/robots.txt",
      "/en/athletes/_-14000001/bests",
      "/en/athletes/_-14000001/bests",
    ]);
    expect(sent.map((s) => s.at)).toEqual([
      0,
      WORLD_ATHLETICS_INTERVAL_MS,
      2 * WORLD_ATHLETICS_INTERVAL_MS,
    ]);
    expect(sent.every((s) => s.agent === WORLD_ATHLETICS_USER_AGENT)).toBe(true);
    expect(WORLD_ATHLETICS_USER_AGENT).toMatch(/french-track-prono.*@/);
  });

  it("answers null for an unknown page or a page without an athlete", async () => {
    const { source } = site({
      "/robots.txt": { status: 404 },
      "/en/athletes/_-14000002/bests": { status: 200, body: "<html>Page not found!</html>" },
    });
    expect(await source.readPage("14000002")).toBeNull();
    expect(await source.readPage("14000003")).toBeNull();
  });

  it.each([429, 403, 500])("stops at once on an HTTP %i, with no retry", async (status) => {
    const { source, sent } = site({
      "/robots.txt": { status: 200, body: ROBOTS },
      "/en/athletes/_-14000001/bests": { status },
    });
    await expect(source.readPage("14000001")).rejects.toMatchObject({
      code: "WORLD_ATHLETICS_UNAVAILABLE",
      cause: `HTTP ${status}`,
    });
    expect(sent).toHaveLength(2);
  });

  it("never asks for a page robots.txt disallows", async () => {
    const { source, sent } = site({
      "/robots.txt": { status: 200, body: "User-agent: *\nDisallow: /en/athletes/" },
    });
    await expect(source.readPage("14000001")).rejects.toMatchObject({
      code: "WORLD_ATHLETICS_UNAVAILABLE",
    });
    expect(sent).toHaveLength(1);
  });

  it("asks for nothing with an id that is not a World Athletics one", async () => {
    const { source, sent } = site({});
    expect(await source.readPage("../account")).toBeNull();
    expect(sent).toHaveLength(0);
  });
});

/**
 * A site whose requests go wrong as listed, in order: "network" (fetch rejects), "body" (the
 * answer is cut while read), a status, then 200 once the list is over. robots.txt always answers.
 */
function flakySite(...failures: ("network" | "body" | number)[]) {
  let clock = 0;
  let inFlight = 0;
  let overlapped = false;
  const sent: number[] = [];
  const fetch = (async (url: string) => {
    overlapped ||= inFlight > 0;
    inFlight++;
    try {
      await Promise.resolve();
      if (url.endsWith("/robots.txt")) return new Response(ROBOTS);
      sent.push(clock);
      const failure = failures.shift();
      if (failure === "network") throw new TypeError("fetch failed");
      if (failure === "body") {
        return new Response(
          new ReadableStream({
            start: (controller) => controller.error(new DOMException("timed out", "TimeoutError")),
          }),
        );
      }
      return new Response(WORLD_ATHLETICS_PAGE, { status: failure ?? 200 });
    } finally {
      inFlight--;
    }
  }) as typeof globalThis.fetch;
  return {
    sent,
    overlapped: () => overlapped,
    source: createWorldAthleticsSource({
      fetch,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    }),
  };
}

describe("createWorldAthleticsSource, when the network fails", () => {
  it.each(["network", "body"] as const)(
    "tries again after a %s failure, waiting longer than the usual 2 s",
    async (failure) => {
      const { source, sent } = flakySite(failure, failure);

      const page = await source.readPage("14000001");

      expect(page).toMatchObject({ id: "14000001" });
      expect(sent).toHaveLength(3);
      expect(sent[1] - sent[0]).toBe(WORLD_ATHLETICS_RETRY_DELAYS_MS[0]);
      expect(sent[2] - sent[1]).toBe(WORLD_ATHLETICS_RETRY_DELAYS_MS[1]);
      expect(Math.min(...WORLD_ATHLETICS_RETRY_DELAYS_MS)).toBeGreaterThan(
        WORLD_ATHLETICS_INTERVAL_MS,
      );
    },
  );

  it("stops after 2 new tries", async () => {
    const { source, sent } = flakySite("network", "network", "network");
    await expect(source.readPage("14000001")).rejects.toMatchObject({
      code: "WORLD_ATHLETICS_UNAVAILABLE",
      cause: "network: fetch failed",
    });
    expect(sent).toHaveLength(3);
  });

  it.each([429, 403])("never tries again after an HTTP %i, even on a retry", async (status) => {
    const { source, sent } = flakySite("network", status);
    await expect(source.readPage("14000001")).rejects.toMatchObject({ cause: `HTTP ${status}` });
    expect(sent).toHaveLength(2);
  });

  it("keeps one request at a time, 2 s apart at least, new tries included", async () => {
    const { source, sent, overlapped } = flakySite("network");

    await Promise.all([source.readPage("14000001"), source.readPage("14000002")]);

    expect(overlapped()).toBe(false);
    expect(sent).toHaveLength(3);
    for (let i = 1; i < sent.length; i++) {
      expect(sent[i] - sent[i - 1]).toBeGreaterThanOrEqual(WORLD_ATHLETICS_INTERVAL_MS);
    }
  });
});

describe("robotsAllows", () => {
  it("follows the « * » group: athlete pages allowed, search and account not", () => {
    expect(robotsAllows(ROBOTS, "french-track-prono", "/en/athletes/_-14000001/bests")).toBe(true);
    expect(robotsAllows(ROBOTS, "french-track-prono", "/en/search?q=duplantis")).toBe(false);
    expect(robotsAllows(ROBOTS, "french-track-prono", "/account/profile")).toBe(false);
  });

  it("prefers the group of our agent, and the longest rule, Allow on a tie", () => {
    const robots = [
      "User-agent: *",
      "Disallow: /",
      "",
      "User-agent: French-Track-Prono",
      "Disallow: /en/",
      "Allow: /en/athletes/",
    ].join("\n");
    expect(robotsAllows(robots, "french-track-prono", "/en/athletes/_-1/bests")).toBe(true);
    expect(robotsAllows(robots, "french-track-prono", "/en/news")).toBe(false);
    expect(robotsAllows(robots, "other-bot", "/en/athletes/_-1/bests")).toBe(false);
    expect(robotsAllows("User-agent: *\nDisallow: /a\nAllow: /a", "x", "/a")).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow: /*.php$", "x", "/x.php")).toBe(false);
    expect(robotsAllows("User-agent: *\nDisallow:", "x", "/anything")).toBe(true);
  });
});
