import { expect, type BrowserContext, type Page } from "@playwright/test";

import { totpCode } from "../src/infra/contract/totp";

/** The back-office menu: a drop-down on a phone, opened before following one of its sections. */
export function adminMenu(page: Page) {
  return page.getByRole("navigation", { name: "Sections du back-office" });
}

export async function openAdminSection(page: Page, name: string) {
  const menu = adminMenu(page);
  const link = menu.getByRole("link", { name });
  const from = page.url();
  // On the slow shared pre-production a click can land before the page has hydrated and be lost
  // (#1520, #1529): click again until the page changes, instead of waiting once for a lost click.
  await expect(async () => {
    const toggle = menu.locator("summary");
    if ((await toggle.isVisible()) && !(await link.isVisible()))
      await toggle.click({ timeout: 5_000 });
    await link.click({ timeout: 5_000 });
    await expect(page).not.toHaveURL(from, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
}

/** The key of each test admin's authenticator app, read under the QR code. */
const appKeys = new WeakMap<BrowserContext, string>();

/**
 * Passes the second factor of the back-office (#1296) as an admin does with their app: the first
 * time, sets the app up from the key shown under the QR code; then types the code of the moment.
 * Call it once the player is made admin (SQL), before the first back-office page. Never needs a
 * stored key: the one shown on screen is kept for the run (docs/SETUP.md, « Double vérification »).
 */
export async function passSecondFactor(page: Page) {
  await page.goto("/admin/securite");
  // Already passed in this session: the page sends the admin on.
  if (new URL(page.url()).pathname !== "/admin/securite") return;
  const start = page.getByRole("button", { name: "Afficher mon QR code" });
  const code = page.getByLabel("Code de l'appli");
  await start.or(code).first().waitFor();
  if (await start.isVisible()) {
    await start.click();
    const key = page.getByTestId("second-factor-secret");
    await key.waitFor();
    appKeys.set(page.context(), (await key.innerText()).trim());
  }
  const appKey = appKeys.get(page.context());
  if (!appKey) throw new Error("this admin set up their app outside the test: no key to use");
  // On the slow shared pre-production the click can land before the page has hydrated and be lost
  // (#1522): type a fresh code and click again until the page moves on. A click that did land can
  // be followed by a slow redirect (#1524): the page may have moved on between two attempts, so an
  // attempt first checks where it is, and the fill and the click give up fast instead of waiting
  // on a form that is gone.
  const moved = () => new URL(page.url()).pathname !== "/admin/securite";
  await expect(async () => {
    if (!moved()) {
      await code.fill(totpCode(appKey), { timeout: 5_000 });
      await page.getByRole("button", { name: "Valider" }).click({ timeout: 5_000 });
    }
    await page.waitForURL((url) => url.pathname !== "/admin/securite", { timeout: 20_000 });
  }).toPass({ timeout: 90_000 });
  // Let the redirect finish: a goto sent while it is still loading is aborted (ERR_ABORTED) on
  // the slower pre-production.
  await page.waitForLoadState("load");
}
