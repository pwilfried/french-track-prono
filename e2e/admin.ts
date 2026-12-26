import type { BrowserContext, Page } from "@playwright/test";

import { totpCode } from "../src/infra/contract/totp";
import { expect } from "./fixtures";

/** The back-office menu: a drop-down on a phone, opened before following one of its sections. */
export function adminMenu(page: Page) {
  return page.getByRole("navigation", { name: "Sections du back-office" });
}

/** The entry of the menu that holds each page that is only a tab (#2308). */
const ENTRY_OF_TAB: Record<string, string> = {
  "Tableau de bord": "À faire",
  Soirées: "À faire",
  Meetings: "Athlètes",
  Disciplines: "Athlètes",
  Clubs: "Joueurs",
  Annonces: "Messages",
  Sondages: "Messages",
  Push: "Messages",
  Anecdotes: "Messages",
  Barème: "Règles du jeu",
  Jokers: "Règles du jeu",
  Récompenses: "Règles du jeu",
  Équipe: "Administration",
  Historique: "Administration",
};

/**
 * Opens a page of the back-office from its menu entry or its tab: a tab is reached through its
 * entry, then its own tab (the first tab is where the entry leads).
 */
export async function openAdminSection(page: Page, name: string) {
  const entry = ENTRY_OF_TAB[name] ?? name;
  const menu = adminMenu(page);
  const link = menu.getByRole("link", { name: entry, exact: true });
  const from = page.url();
  // The page has hydrated (e2e/fixtures.ts, #1526): the clicks are not lost (#1520, #1529).
  const toggle = menu.locator("summary");
  if ((await toggle.isVisible()) && !(await link.isVisible())) await toggle.click();
  await link.click();
  await page.waitForURL((url) => entry !== name || url.href !== from);
  if (entry !== name) {
    const tab = page.getByRole("tab", { name, exact: true });
    if ((await tab.getAttribute("aria-selected")) !== "true") {
      const before = page.url();
      await tab.click();
      await page.waitForURL((url) => url.href !== before);
    }
  }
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
  // The page has hydrated (e2e/fixtures.ts, #1526): the click is not lost. The redirect that
  // follows can be slow on pre-production (#1524): wait for it as long as the test allows.
  await code.fill(totpCode(appKey));
  await page.getByRole("button", { name: "Valider" }).click();
  await page.waitForURL((url) => url.pathname !== "/admin/securite");
  // Let the redirect finish: a goto sent while it is still loading is aborted (ERR_ABORTED) on
  // the slower pre-production.
  await page.waitForLoadState("load");
}

/** Finds a player by pseudo in the back-office list, then opens their file on one of its tabs. */
export async function openPlayerFile(page: Page, pseudo: string, tab: "Support" | "Modération") {
  await page.goto("/admin/joueurs");
  await page.getByLabel("Chercher un joueur").fill(pseudo);
  await page
    .getByRole("list", { name: "Joueurs" })
    .getByRole("link", { name: `Ouvrir ${pseudo}` })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: pseudo })).toBeVisible();
  await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
  await expect(page.getByRole("tabpanel", { name: new RegExp(`^${tab}`) })).toBeVisible();
}
