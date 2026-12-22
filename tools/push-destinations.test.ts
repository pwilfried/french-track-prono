import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUSH_DESTINATIONS } from "../src/domain/admin-push";

// #2113: the server accepts the same four pages as the back-office, no more.
describe("free push destinations", () => {
  it("are the pages the database accepts for a free push", () => {
    const sql = readFileSync("supabase/migrations/20261222180000_admin_push_link_safe.sql", "utf8");
    const lists = [...sql.matchAll(/link (?:not )?in \(([^)]*)\)/g)].map((m) =>
      m[1].split(",").map((page) => page.trim().replace(/^'|'$/g, "")),
    );
    expect(lists.length).toBeGreaterThanOrEqual(3);
    for (const list of lists) expect([...list].sort()).toEqual([...PUSH_DESTINATIONS].sort());
  });
});
