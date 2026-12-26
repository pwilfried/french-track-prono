import { describe, expect, it } from "vitest";

import { fileHref, listHref, listStateOf } from "./list-state";

describe("the search of the leagues' list, kept in the address", () => {
  it("comes back from the file with the same name and filter", () => {
    const state = { query: "foulées & co", filter: "idle" } as const;
    for (const href of [listHref(state), fileHref("l1", state)]) {
      const url = new URL(href, "https://example.test");
      expect(listStateOf(Object.fromEntries(url.searchParams))).toEqual(state);
    }
  });

  it("stays short with nothing to keep, and ignores what is not a filter", () => {
    expect(fileHref("l1", { query: " ", filter: "all" })).toBe("/admin/ligues/l1");
    expect(listStateOf({ filtre: "toString", nom: ["a", "b"] })).toEqual({
      query: "",
      filter: "all",
    });
  });
});
