import { describe, expect, it } from "vitest";

import { WIKIDATA_USER_AGENT, createWikidataSource } from "./wikidata-source";

type Call = { url: URL; headers: Record<string, string>; at: number };

/** A Wikidata that answers from a list, on a clock that only moves when the adapter sleeps. */
function fakeWikidata(answers: (() => Response)[]) {
  let clock = 0;
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const http = {
    now: () => clock,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      clock += ms;
    },
    fetch: (async (input: URL | RequestInfo, init?: RequestInit) => {
      calls.push({
        url: new URL(String(input)),
        headers: init?.headers as Record<string, string>,
        at: clock,
      });
      const next = answers.shift();
      if (!next) throw new Error("no answer left");
      return next();
    }) as typeof fetch,
  };
  return { http, calls, sleeps };
}

const json =
  (body: unknown, init: ResponseInit = {}) =>
  () =>
    new Response(JSON.stringify(body), { status: 200, ...init });
const lagged = json(
  { error: { code: "maxlag", info: "Waiting for a server: 7 seconds lagged." } },
  { headers: { "Retry-After": "7" } },
);

describe("Wikidata adapter", () => {
  it("names the project and its repository, and asks with maxlag=5", async () => {
    const { http, calls } = fakeWikidata([json({ search: [{ id: "Q1" }, { id: "Q2" }] })]);
    const ids = await createWikidataSource(http).search("Femke Bol", "fr", 10);
    expect(ids).toEqual(["Q1", "Q2"]);
    expect(calls[0].headers["User-Agent"]).toBe(WIKIDATA_USER_AGENT);
    expect(WIKIDATA_USER_AGENT).toContain("https://github.com/pwilfried/french-track-prono");
    const params = Object.fromEntries(calls[0].url.searchParams);
    expect(params).toMatchObject({
      action: "wbsearchentities",
      search: "Femke Bol",
      language: "fr",
      limit: "10",
      maxlag: "5",
      format: "json",
    });
  });

  it("sends the requests one after the other, a second apart at least", async () => {
    const { http, calls } = fakeWikidata([json({ search: [] }), json({ search: [] })]);
    const source = createWikidataSource(http);
    await Promise.all([source.search("A", "en", 10), source.search("A", "fr", 10)]);
    expect(calls.map((c) => c.at)).toEqual([0, 1000]);
  });

  it("waits what Wikidata asks and tries again when its servers lag", async () => {
    const { http, calls, sleeps } = fakeWikidata([lagged, json({ search: [{ id: "Q9" }] })]);
    expect(await createWikidataSource(http).search("A", "en", 10)).toEqual(["Q9"]);
    expect(calls).toHaveLength(2);
    expect(sleeps).toContain(7000);
  });

  it("waits longer and longer when Wikidata turns it down without a Retry-After", async () => {
    const tooMany = json({}, { status: 429 });
    const { http, sleeps } = fakeWikidata([tooMany, tooMany, tooMany, json({ search: [] })]);
    await createWikidataSource(http).search("A", "en", 10);
    expect(sleeps.filter((ms) => ms >= 5000)).toEqual([5000, 10000, 20000]);
  });

  it("gives up with WIKIDATA_UNAVAILABLE when the lag lasts", async () => {
    const { http } = fakeWikidata(Array.from({ length: 6 }, () => lagged));
    await expect(createWikidataSource(http).search("A", "en", 10)).rejects.toMatchObject({
      code: "WIKIDATA_UNAVAILABLE",
    });
  });

  it("gives up at once on a Retry-After of an hour, without sleeping it", async () => {
    const hour = json({}, { status: 429, headers: { "Retry-After": "3600" } });
    const { http, calls, sleeps } = fakeWikidata([hour, hour]);
    await expect(createWikidataSource(http).search("A", "en", 10)).rejects.toMatchObject({
      code: "WIKIDATA_UNAVAILABLE",
      cause: "HTTP 429, Retry-After 3600, after 1 tries, wait too long, gave up",
    });
    expect(calls).toHaveLength(1);
    expect(Math.max(0, ...sleeps)).toBeLessThan(3_600_000);
  });

  it("stops waiting once the waits of one call pass the budget", async () => {
    const minute = json({}, { status: 429, headers: { "Retry-After": "100" } });
    const { http, calls } = fakeWikidata(Array.from({ length: 6 }, () => minute));
    await expect(createWikidataSource(http).search("A", "en", 10)).rejects.toMatchObject({
      code: "WIKIDATA_UNAVAILABLE",
    });
    expect(calls).toHaveLength(4);
  });

  it("throws WIKIDATA_UNAVAILABLE on a network error or an error answer", async () => {
    const down = fakeWikidata([
      () => {
        throw new TypeError("fetch failed");
      },
    ]);
    await expect(createWikidataSource(down.http).search("A", "en", 10)).rejects.toMatchObject({
      code: "WIKIDATA_UNAVAILABLE",
    });
    const broken = fakeWikidata([json({}, { status: 500 })]);
    await expect(createWikidataSource(broken.http).getEntities(["Q1"])).rejects.toMatchObject({
      code: "WIKIDATA_UNAVAILABLE",
    });
  });

  it("keeps the cause of WIKIDATA_UNAVAILABLE: status, API error code, Retry-After or network message", async () => {
    const cause = async (answer: () => Response) => {
      const { http } = fakeWikidata(Array.from({ length: 6 }, () => answer));
      const error = await createWikidataSource(http)
        .search("A", "en", 10)
        .catch((e: unknown) => e);
      return (error as { code: string; cause?: unknown }).cause;
    };
    expect(await cause(json("Forbidden", { status: 403 }))).toBe("HTTP 403");
    expect(await cause(json({}, { status: 429, headers: { "Retry-After": "2" } }))).toBe(
      "HTTP 429, Retry-After 2, after 6 tries",
    );
    expect(await cause(lagged)).toBe("HTTP 200, API error maxlag, Retry-After 7, after 6 tries");
    expect(await cause(json({ error: { code: "cirrussearch-too-busy-error", info: "…" } }))).toBe(
      "HTTP 200, API error cirrussearch-too-busy-error, after 6 tries",
    );
    expect(await cause(json({ error: { code: "missingparam", info: "…" } }))).toBe(
      "HTTP 200, API error missingparam",
    );
    expect(
      await cause(() => {
        throw new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND") });
      }),
    ).toBe("network: fetch failed (getaddrinfo ENOTFOUND)");
    expect(await cause(() => new Response("<html>", { status: 200 }))).toBe("HTTP 200, not JSON");
  });

  it("reads the items by batches of 50 and leaves the missing ones out", async () => {
    const ids = Array.from({ length: 51 }, (_, i) => `Q${i + 1}`);
    const entities = (batch: string[]) =>
      Object.fromEntries(
        batch.map((id) => [id, id === "Q2" ? { id, missing: "" } : { id, claims: {} }]),
      );
    const { http, calls } = fakeWikidata([
      json({ entities: entities(ids.slice(0, 50)) }),
      json({ entities: entities(ids.slice(50)) }),
    ]);
    const read = await createWikidataSource(http).getEntities(ids);
    expect(calls.map((c) => c.url.searchParams.get("ids")?.split("|").length)).toEqual([50, 1]);
    expect(calls[0].url.searchParams.get("languages")).toBe("en|fr|mul");
    expect(read.map((e) => e.id)).toEqual(ids.filter((id) => id !== "Q2"));
  });

  it("reads a batch again without an id Wikidata does not know", async () => {
    const { http, calls } = fakeWikidata([
      json({ error: { code: "no-such-entity", id: "Q999999999999" } }),
      json({ entities: { Q34: { id: "Q34", claims: {} } } }),
    ]);
    const read = await createWikidataSource(http).getEntities(["Q999999999999", "Q34"]);
    expect(calls.map((c) => c.url.searchParams.get("ids"))).toEqual(["Q999999999999|Q34", "Q34"]);
    expect(read.map((e) => e.id)).toEqual(["Q34"]);
  });
});

describe("Wikidata time limit", () => {
  it("stops a request that never answers and throws WIKIDATA_TIMEOUT", async () => {
    const source = createWikidataSource({
      timeoutMs: 20,
      sleep: async () => undefined,
      fetch: (() => new Promise<Response>(() => undefined)) as typeof fetch,
    });
    await expect(source.search("Someone", "fr", 5)).rejects.toMatchObject({
      code: "WIKIDATA_TIMEOUT",
    });
  });
});
