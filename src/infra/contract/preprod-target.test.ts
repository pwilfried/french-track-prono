import { describe, expect, it } from "vitest";

import { PREPROD_PROJECT_REF, preprodProjectRef } from "./database";

// The SQL of the end-to-end tests deletes what they made (#1361): it may only reach the
// pre-production database, never the production one.
describe("pre-production target of the test SQL", () => {
  it("accepts the pre-production project", () => {
    expect(
      preprodProjectRef({ SUPABASE_PROJECT_REF: PREPROD_PROJECT_REF, SUPABASE_ACCESS_TOKEN: "t" }),
    ).toBe(PREPROD_PROJECT_REF);
  });

  it("refuses any other project, production included", () => {
    expect(() =>
      preprodProjectRef({
        SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        SUPABASE_ACCESS_TOKEN: "t",
      }),
    ).toThrow(/not the pre-production project/);
  });

  it("refuses to run without a project or a token", () => {
    expect(() => preprodProjectRef({ SUPABASE_ACCESS_TOKEN: "t" })).toThrow(/are needed/);
    expect(() => preprodProjectRef({ SUPABASE_PROJECT_REF: PREPROD_PROJECT_REF })).toThrow(
      /are needed/,
    );
  });
});
