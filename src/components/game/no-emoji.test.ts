import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { messages } from "@/app/messages.fr";

// Pictographs, dingbats, flags and the emoji variation selector (decision of 12 Dec 2026).
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;

describe("the game direction components", () => {
  it.each(readdirSync(__dirname).filter((file) => file.endsWith(".tsx")))(
    "draws %s without any emoji",
    (file) => {
      expect(readFileSync(join(__dirname, file), "utf8")).not.toMatch(EMOJI);
    },
  );

  // The reveal (#1725), its reactions too since #1728.
  it.each(
    readdirSync(join(__dirname, "../reveal")).filter(
      (file) => file.endsWith(".tsx") && !file.endsWith(".stories.tsx"),
    ),
  )("draws the reveal component %s without any emoji", (file) => {
    expect(readFileSync(join(__dirname, "../reveal", file), "utf8")).not.toMatch(EMOJI);
  });

  // The league page (#1751), the reactions of its feed too since #1728.
  it.each(
    readdirSync(join(__dirname, "../leagues")).filter(
      (file) => file.endsWith(".tsx") && !file.endsWith(".stories.tsx"),
    ),
  )("draws the league component %s without any emoji", (file) => {
    expect(readFileSync(join(__dirname, "../leagues", file), "utf8")).not.toMatch(EMOJI);
  });

  it("draws the reports of the feed in the back-office without any emoji (#1728)", () => {
    expect(
      readFileSync(join(__dirname, "../../app/admin/ligues/feed-reports.tsx"), "utf8"),
    ).not.toMatch(EMOJI);
  });

  // Ma communauté (#1727): no emoji in the cards, the pictos are drawn.
  it.each(
    readdirSync(join(__dirname, "../community")).filter(
      (file) => file.endsWith(".tsx") && !file.endsWith(".stories.tsx"),
    ),
  )("draws the community component %s without any emoji", (file) => {
    expect(readFileSync(join(__dirname, "../community", file), "utf8")).not.toMatch(EMOJI);
  });

  it("write the texts of the community page without any emoji", () => {
    const source = (_: string, v: unknown) => (typeof v === "function" ? String(v) : v);
    expect(JSON.stringify(messages.community.feed, source)).not.toMatch(EMOJI);
    expect(JSON.stringify(messages.community.announcement, source)).not.toMatch(EMOJI);
  });

  it("write the texts of the leagues and of the reactions without any emoji", () => {
    // A function is read by its source: its arguments are unknown.
    const source = (_: string, v: unknown) => (typeof v === "function" ? String(v) : v);
    expect(JSON.stringify(messages.leagues, source)).not.toMatch(EMOJI);
    expect(JSON.stringify(messages.leagueResult, source)).not.toMatch(EMOJI);
    expect(JSON.stringify(messages.reactions, source)).not.toMatch(EMOJI);
  });

  it("write their texts without any emoji", () => {
    expect(
      JSON.stringify(messages.game, (_, v) => (typeof v === "function" ? v(1, 5) : v)),
    ).not.toMatch(EMOJI);
  });
});

// Every text and component a player sees (#1843), the back-office too (#1851): the messages file
// and every source of src/, supabase/functions and the new migrations, without the stories and the
// tests. ✓ and ✕ are text signs, not emoji; ★ and ✎ are marks of the back-office labels kept in
// the messages file.
const SIGNS = /[✓✕★✎]/gu;
const ROOT = join(__dirname, "../../..");

function sourcesIn(dir: string, extensions = /\.(tsx?|mjs)$/): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === "__snapshots__" ? [] : sourcesIn(path, extensions);
    return extensions.test(name) && !/\.(stories|test)\.(tsx?|mjs)$/.test(name) ? [path] : [];
  });
}

const named = (paths: string[]) => paths.map((path) => [path.slice(ROOT.length + 1), path]);

describe("the screens a player sees (#1843)", () => {
  it("writes every message without any emoji", () => {
    const source = readFileSync(join(__dirname, "../../app/messages.fr.ts"), "utf8");
    expect(source.replace(SIGNS, "")).not.toMatch(EMOJI);
  });

  it.each(named(sourcesIn(join(ROOT, "src"))))("draws %s without any emoji", (_, path) => {
    expect(readFileSync(path, "utf8").replace(SIGNS, "")).not.toMatch(EMOJI);
  });
});

describe("the notifications and the database (#1851)", () => {
  it.each(named(sourcesIn(join(ROOT, "supabase/functions"))))(
    "writes %s without any emoji",
    (_, path) => {
      expect(readFileSync(path, "utf8").replace(SIGNS, "")).not.toMatch(EMOJI);
    },
  );

  // The migrations before this one keep their history; every new one is checked.
  const FIRST = "20261218090000";
  const migrations = join(ROOT, "supabase/migrations");
  it.each(
    named(
      readdirSync(migrations)
        .filter((name) => name.endsWith(".sql") && name.slice(0, FIRST.length) >= FIRST)
        .map((name) => join(migrations, name)),
    ),
  )("writes the migration %s without any emoji", (_, path) => {
    expect(readFileSync(path, "utf8").replace(SIGNS, "")).not.toMatch(EMOJI);
  });

  it("checks this migration and those after it", () => {
    expect(readdirSync(migrations).some((name) => name.startsWith(FIRST))).toBe(true);
  });
});
