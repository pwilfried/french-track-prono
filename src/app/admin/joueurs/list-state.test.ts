import { describe, expect, it } from "vitest";

import { fileHref, listHref, listStateOf } from "./list-state";

describe("the search of the players' list, kept in the address", () => {
  it("comes back from the file with the same pseudo and filter", () => {
    const state = { query: "tom & léa", filter: "reported" } as const;
    const back = new URL(listHref(state), "https://example.test");
    expect(back.pathname).toBe("/admin/joueurs");
    expect(listStateOf(Object.fromEntries(back.searchParams))).toEqual(state);
  });

  it("opens a tab of the file without losing the search", () => {
    const state = { query: "tom", filter: "all" } as const;
    expect(fileHref("p1", state)).toBe("/admin/joueurs/p1?pseudo=tom");
    expect(fileHref("p1", state, "support")).toBe("/admin/joueurs/p1?pseudo=tom&onglet=support");
    expect(fileHref("p1", { query: "", filter: "all" })).toBe("/admin/joueurs/p1");
  });

  it("never holds an e-mail address", () => {
    const state = { query: "tom@example.test", filter: "all" } as const;
    expect(listHref(state)).toBe("/admin/joueurs");
    expect(listStateOf({ pseudo: "tom@example.test" }).query).toBe("");
  });

  it("ignores what is not a filter", () => {
    expect(listStateOf({ filtre: "toString" })).toEqual({ query: "", filter: "all" });
    expect(listStateOf({ pseudo: ["a", "b"] })).toEqual({ query: "", filter: "all" });
  });
});
