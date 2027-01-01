import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const e2e = join(__dirname, "..", "e2e");
const sources = readdirSync(e2e).filter((file) => file.endsWith(".ts"));
const specs = sources.filter((file) => file.endsWith(".spec.ts"));

// The `test` of Playwright itself would skip the wait for hydration of e2e/fixtures.ts (#1526).
const PLAYWRIGHT_TEST = /import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*"@playwright\/test"/;

// Accounts the clean-up keeps for 5 hours: the player of a speed measurement (perf/pages.spec.ts,
// ci/preprod/cleanup-e2e.sql). One made by a spec would fail the teardown of its shard.
const SPEED_PLAYER = /newPlayer\(\s*["'`]perf["'`-]|e2e-perf-/;

const MAIN_ROLE = /\.getByRole\(\s*["'`]main["'`]/g;
const SELECTOR = /\.(?:locator|waitForSelector)\(\s*(["'`])((?:(?!\1)[^])*)\1/g;
// The <main> of a selector, unless it asks for the skeleton itself (`main[aria-busy]`).
const MAIN_ELEMENT = /(?:^|[\s>+~,(])(?:main|#main)(?![\w-]|\[aria-busy)/;

/**
 * The locators that also match the loading skeleton, a second `<main>` beside the page that
 * arrives (#871, #3180): `mainOf` of e2e/fixtures.ts is the only way to look for `<main>`.
 */
function bareMainLocators(source: string): string[] {
  return [
    ...[...source.matchAll(MAIN_ROLE)].map(([call]) => call),
    ...[...source.matchAll(SELECTOR)]
      .filter(([, , selector]) => MAIN_ELEMENT.test(selector!))
      .map(([call]) => call),
  ];
}

describe("the locators of <main>", () => {
  it.each([
    `page.locator("main")`,
    `page.locator("#main")`,
    `page\n  .locator("main li")`,
    `page.locator(\n  "main section",\n)`,
    'page.locator(`main a[href="/epreuves/${slug}"]`)',
    `page.locator("header, main > ul")`,
    `page.locator('main:not([aria-busy="true"])')`,
    `page.waitForSelector("main")`,
    `page.getByRole("main")`,
  ])("refuses %s", (source) => {
    expect(bareMainLocators(source)).toHaveLength(1);
  });

  it.each([
    `mainOf(page).locator("li")`,
    `page.locator("main[aria-busy]")`,
    `page.locator(".main-nav")`,
    `page.locator("#main-menu")`,
    `page.getByText("main")`,
  ])("accepts %s", (source) => {
    expect(bareMainLocators(source)).toEqual([]);
  });

  it.each(sources.filter((file) => file !== "fixtures.ts"))("%s goes through mainOf", (file) => {
    expect(bareMainLocators(readFileSync(join(e2e, file), "utf8"))).toEqual([]);
  });
});

describe("the end-to-end specs", () => {
  it.each(specs)("%s takes its test from the shared fixtures", (file) => {
    const source = readFileSync(join(e2e, file), "utf8");
    expect(source).not.toMatch(PLAYWRIGHT_TEST);
    expect(source).toMatch(/from "\.\/(fixtures|manager-season)"/);
  });

  it.each(specs)("%s leaves the account name of the speed measurement alone", (file) => {
    expect(readFileSync(join(e2e, file), "utf8")).not.toMatch(SPEED_PLAYER);
  });
});
