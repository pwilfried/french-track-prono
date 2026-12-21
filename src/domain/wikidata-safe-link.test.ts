import { describe, expect, it } from "vitest";

import { MAX_SAFE_LINKS, safeWikidataLinks, type LinkToReview } from "./wikidata-safe-link";

const candidate = (over: Partial<LinkToReview["candidates"][number]> = {}) => ({
  wikidataId: "Q1",
  label: "Zoé Inventée",
  countryCode: "FRA",
  ...over,
});
const review = (id: string, over: Partial<LinkToReview> = {}): LinkToReview => ({
  athleteId: id,
  name: "Zoe Inventee",
  countryCode: "FRA",
  candidates: [candidate({ wikidataId: `Q${id}` })],
  ...over,
});

describe("the safe Wikidata links", () => {
  it("links one candidate whose name and country are ours, accents and case aside", () => {
    expect(safeWikidataLinks([review("7")])).toEqual([{ athleteId: "7", wikidataId: "Q7" }]);
  });

  it("leaves out an athlete with two candidates, even when both agree", () => {
    const two = review("7", { candidates: [candidate(), candidate({ wikidataId: "Q9" })] });
    expect(safeWikidataLinks([two])).toEqual([]);
  });

  it("leaves out a candidate of another country, another name, or no country", () => {
    expect(
      safeWikidataLinks([
        review("1", { candidates: [candidate({ countryCode: "GBR" })] }),
        review("2", { candidates: [candidate({ label: "Zoé Inventive" })] }),
        review("3", { candidates: [candidate({ countryCode: null })] }),
        review("4", { name: "!!!", candidates: [candidate({ label: "???" })] }),
      ]),
    ).toEqual([]);
  });

  it("never gives the same item to two athletes", () => {
    const same = (id: string) => review(id, { candidates: [candidate({ wikidataId: "Q5" })] });
    expect(safeWikidataLinks([same("1"), same("2")])).toEqual([]);
  });

  it("takes at most MAX_SAFE_LINKS athletes", () => {
    const many = Array.from({ length: MAX_SAFE_LINKS + 5 }, (_, i) => review(String(1000 + i)));
    expect(safeWikidataLinks(many)).toHaveLength(MAX_SAFE_LINKS);
  });
});
