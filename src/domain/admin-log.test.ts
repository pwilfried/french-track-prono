import { describe, expect, it } from "vitest";

import {
  ADMIN_ACTION_KINDS,
  ADMIN_LOG_CATEGORIES,
  canUndo,
  categoryOf,
  changesOf,
  isAdminLogCategory,
  kindsOf,
} from "./admin-log";

describe("categoryOf", () => {
  it("puts sign-ins, admin changes, e-mail searches, data exports and players signed out in security", () => {
    expect(kindsOf("security")).toEqual([
      "admin_sign_in",
      "add_admin",
      "remove_admin",
      "search_email",
      "export_personal_data",
      "sign_out_player",
    ]);
  });

  it("gives every kind exactly one category", () => {
    const all = ADMIN_LOG_CATEGORIES.flatMap(kindsOf);
    expect([...all].sort()).toEqual([...ADMIN_ACTION_KINDS].sort());
    expect(categoryOf("set_results")).toBe("results");
    expect(categoryOf("set_rule")).toBe("settings");
    expect(categoryOf("moderate_player")).toBe("moderation");
  });

  it("knows its categories only", () => {
    expect(isAdminLogCategory("security")).toBe(true);
    expect(isAdminLogCategory("everything")).toBe(false);
  });
});

describe("changesOf", () => {
  it("lists the values that changed, in the order of the fields", () => {
    expect(
      changesOf(
        { wrong_place: 3, flair_bonus: 5, exact_slot: 10 },
        { wrong_place: 4, flair_bonus: 0, exact_slot: 10 },
      ),
    ).toEqual([
      { field: "wrong_place", before: 3, after: 4 },
      { field: "flair_bonus", before: 5, after: 0 },
    ]);
  });

  it("names a nested value by its path and keeps a list whole", () => {
    expect(
      changesOf(
        { rules: { budget: 100, quotas: [1, 2] }, competitions: ["a"] },
        { rules: { budget: 120, quotas: [1, 2] }, competitions: ["a", "b"] },
      ),
    ).toEqual([
      { field: "rules.budget", before: 100, after: 120 },
      { field: "competitions", before: ["a"], after: ["a", "b"] },
    ]);
  });

  it("shows a value that appears or goes as missing on one side", () => {
    expect(changesOf({}, { double: true })).toEqual([
      { field: "double", before: undefined, after: true },
    ]);
  });

  it("has nothing to show without both sides", () => {
    expect(changesOf(null, { a: 1 })).toEqual([]);
    expect(changesOf({ a: 1 }, { a: 1 })).toEqual([]);
  });
});

describe("canUndo", () => {
  it("undoes a reversible line that nobody undid yet", () => {
    expect(canUndo({ reversible: true, undoneBy: null })).toBe(true);
    expect(canUndo({ reversible: true, undoneBy: "x" })).toBe(false);
    expect(canUndo({ reversible: false, undoneBy: null })).toBe(false);
  });
});
