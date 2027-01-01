import { test as base, type Browser, type Page } from "@playwright/test";

import { sqlStatementCount } from "../src/infra/contract/database";
import { recordTiming } from "./timings";

export { expect, type Page } from "@playwright/test";

/** How long a page may take to hydrate once loaded: the slow shared pre-production included. */
const HYDRATION_TIMEOUT = 30_000;

/**
 * Waits until React has hydrated the page (#1526): the root layout has set `data-hydrated` on
 * `<html>` (src/components/shell/hydration-marker.tsx), and every button and field is owned by
 * React, those of a page streamed behind a `loading.tsx` too. Hidden inputs are left out: React
 * never takes over the `$ACTION_*` ones it renders for a server action's form, and nobody clicks
 * them. Before that, a click on the slow pre-production can land and be lost (#1520, #1522,
 * #1524). Nothing to wait for when the network is cut (a page from the service worker's cache) or
 * on a page that is not the app's (no Next.js script, like the offline page).
 */
export async function waitForHydration(page: Page) {
  await page.waitForFunction(
    () => {
      if (!navigator.onLine || !document.querySelector('script[src*="/_next/"]')) return true;
      if (document.documentElement.dataset.hydrated !== "1") return false;
      const owned = (element: Element) =>
        Object.keys(element).some((key) => key.startsWith("__reactProps$"));
      return [
        ...document.querySelectorAll("button, input:not([type=hidden]), select, textarea"),
      ].every(owned);
    },
    undefined,
    { timeout: HYDRATION_TIMEOUT, polling: 100 },
  );
}

/** Makes `page.goto` and `page.reload` of this page come back only once the page has hydrated. */
function waitForHydrationOnLoad(page: Page) {
  const goto = page.goto.bind(page);
  page.goto = async (...args) => {
    const response = await goto(...args);
    await waitForHydration(page);
    return response;
  };
  const reload = page.reload.bind(page);
  page.reload = async (...args) => {
    const response = await reload(...args);
    await waitForHydration(page);
    return response;
  };
}

/**
 * The install offers (#2597) would cover the pages under test: every page says they are done,
 * unless the test asked for them with `allowInstallOffers`.
 */
function silenceInstallOffers() {
  if (!sessionStorage.getItem("e2e.install-offers")) {
    localStorage.setItem("ftp.install", JSON.stringify({ done: true }));
  }
}

/** From the next navigation, this tab gets the install offers of a new device. */
export async function allowInstallOffers(page: Page) {
  await page.evaluate(() => {
    sessionStorage.setItem("e2e.install-offers", "1");
    localStorage.removeItem("ftp.install");
  });
}

/** Reads still work, writes throw: from the next navigation of this page. */
export const fillStorage = (page: Page) =>
  page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });

/**
 * The `<main>` of the page, never its loading skeleton: after a click, `loading.tsx` shows a second
 * `<main aria-busy>` that can still be there beside the page that arrives, and a bare `main` then
 * matches both (#871, #3180). Specs look for `<main>` through it only (tools/e2e-fixtures.test.ts).
 */
export const mainOf = (page: Page) => page.locator('main:not([aria-busy="true"])');

/** The requests the page sends to evil.test from now on. */
export function requestsOutside(page: Page): string[] {
  const outside: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).hostname.endsWith("evil.test")) outside.push(request.url());
  });
  return outside;
}

/** Every page of every context the browser opens, the test's own and `browser.newContext()`. */
function waitForHydrationInEveryContext(browser: Browser) {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...args) => {
    const context = await newContext(...args);
    context.on("page", waitForHydrationOnLoad);
    await context.addInitScript(silenceInstallOffers);
    return context;
  };
}

/**
 * The `test` of every spec: the same as Playwright's, with navigations that wait for hydration
 * before the test goes on to click (#1526). No retry of a lost click in the tests themselves.
 */
export const test = base.extend<{ timing: void }>({
  // Notes the duration and the SQL statements of each test, for the job summary (e2e/timings.ts).
  timing: [
    async ({}, use, testInfo) => {
      const started = Date.now();
      const statements = sqlStatementCount();
      await use();
      recordTiming({
        file: testInfo.file.replace(/^.*\/e2e\//, "e2e/"),
        ms: Date.now() - started,
        statements: sqlStatementCount() - statements,
      });
    },
    { auto: true },
  ],
  browser: [
    async ({ browser }, use) => {
      waitForHydrationInEveryContext(browser);
      await use(browser);
    },
    { scope: "worker" },
  ],
});
