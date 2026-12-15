import { describe, expect, it, vi } from "vitest";

import {
  DUPLANTIS,
  SWEDEN,
  skipWhenWikidataLags,
  wikidataLagCause,
  wikidataSourceContract,
} from "./contract/wikidata-source.contract";
import { createInMemoryWikidataSource, createWikidataSource } from "./index";
import { WIKIDATA_API, WIKIDATA_MAXLAG, WIKIDATA_USER_AGENT } from "./wikidata/wikidata-source";
import { UseCaseError } from "@/application/errors";
import type { WikidataStatement } from "@/domain/wikidata-match";

const item = (id: string): WikidataStatement => ({
  rank: "normal",
  mainsnak: { snaktype: "value", datavalue: { type: "wikibase-entityid", value: { id } } },
});

wikidataSourceContract("in-memory fake", () =>
  createInMemoryWikidataSource([
    {
      id: DUPLANTIS,
      labels: { en: { value: "Armand Duplantis" }, fr: { value: "Armand Duplantis" } },
      aliases: { en: [{ value: "Mondo Duplantis" }] },
      claims: {
        P31: [item("Q5")],
        P641: [item("Q542")],
        P21: [item("Q6581097")],
        P1532: [item(SWEDEN)],
        P27: [item(SWEDEN), item("Q30")],
        P2416: [item("Q185027")],
        P569: [
          {
            rank: "normal",
            mainsnak: {
              snaktype: "value",
              datavalue: { type: "time", value: { time: "+1999-11-10T00:00:00Z", precision: 11 } },
            },
          },
        ],
      },
      sitelinks: { frwiki: { title: "Armand Duplantis" }, enwiki: { title: "Armand Duplantis" } },
    },
    {
      id: SWEDEN,
      labels: { en: { value: "Sweden" } },
      claims: {
        P984: [
          {
            rank: "normal",
            mainsnak: { snaktype: "value", datavalue: { type: "string", value: "SWE" } },
          },
        ],
      },
    },
  ]),
);

describe("wikidataLagCause", () => {
  it("gives the cause of a Wikidata that stayed busy through every try", () => {
    const lagged = new UseCaseError("WIKIDATA_UNAVAILABLE", {
      cause: "HTTP 200, API error maxlag, Retry-After 5, after 6 tries",
    });
    expect(wikidataLagCause(lagged)).toBe(
      "HTTP 200, API error maxlag, Retry-After 5, after 6 tries",
    );
  });

  it("leaves out a refused request, a network failure and a failed check", () => {
    const refused = new UseCaseError("WIKIDATA_UNAVAILABLE", {
      cause: "HTTP 200, API error badvalue",
    });
    const network = new UseCaseError("WIKIDATA_UNAVAILABLE", { cause: "network: fetch failed" });
    expect(wikidataLagCause(refused)).toBeNull();
    expect(wikidataLagCause(network)).toBeNull();
    expect(wikidataLagCause(new Error("expected [] to contain 'Q20740797'"))).toBeNull();
  });
});

describe("skipWhenWikidataLags", () => {
  const lag = "HTTP 503, after 6 tries";

  it("skips a test that meets a lagging Wikidata, with the cause", async () => {
    const skip = vi.fn();
    await skipWhenWikidataLags(async () => {
      throw new UseCaseError("WIKIDATA_UNAVAILABLE", { cause: lag });
    })({ skip });
    expect(skip).toHaveBeenCalledWith(`Wikidata lags: ${lag}`);
  });

  it("still fails a test on a wrong result", async () => {
    const skip = vi.fn();
    const check = skipWhenWikidataLags(async () => {
      expect([]).toContain(DUPLANTIS);
    });
    await expect(check({ skip })).rejects.toThrow(DUPLANTIS);
    expect(skip).not.toHaveBeenCalled();
  });
});

// The real adapter runs only when Wikidata answers without lag: skipped without network, and
// when its servers lag (the adapter would wait, and the test would time out). A lag that starts
// mid-run skips the test it meets, with the cause (#1659).
async function wikidataState(): Promise<"ready" | "offline" | "lagged"> {
  try {
    const response = await fetch(
      `${WIKIDATA_API}?action=query&meta=siteinfo&format=json&maxlag=${WIKIDATA_MAXLAG}`,
      { headers: { "User-Agent": WIKIDATA_USER_AGENT }, signal: AbortSignal.timeout(5000) },
    );
    if (!response.ok) return response.status === 503 ? "lagged" : "offline";
    const answer = (await response.json()) as { error?: { code?: string } };
    return answer.error?.code === "maxlag" ? "lagged" : "ready";
  } catch {
    return "offline";
  }
}

const state = await wikidataState();
if (state === "ready") {
  wikidataSourceContract("Wikidata", () => createWikidataSource(), { skipWhenLagged: true });
} else {
  describe("Wikidata source", () => {
    const why = state === "lagged" ? "Wikidata's servers lag" : "Wikidata does not answer";
    it.skip(`is skipped: ${why}`, () => {});
  });
}
