import { describe, expect, it } from "vitest";

import { draftQuery, draftValues } from "./draft";

describe("the draft of the scale kept in the address", () => {
  it("reads back what it wrote", () => {
    const query = draftQuery([
      { key: "flair_bonus", before: 2, after: 0 },
      { key: "flair_threshold", before: 0.15, after: 0.2 },
    ]);

    expect(query).toBe("flair_bonus=0&flair_threshold=0.2");
    expect(draftValues(new URLSearchParams(query))).toEqual([
      { key: "flair_bonus", value: 0 },
      { key: "flair_threshold", value: 0.2 },
    ]);
  });

  it("leaves out what is not a rule, and an empty value, which is not 0", () => {
    expect(draftValues(new URLSearchParams("enregistre=1&flair_bonus="))).toEqual([]);
  });
});
