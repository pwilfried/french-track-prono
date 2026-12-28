import { messages } from "../src/app/messages.fr";
import { sql } from "../src/infra/contract/database";
import { comingCompetition, deleteCompetition } from "./competitions";
import { allowInstallOffers, expect, fillStorage, type Page, test } from "./fixtures";
import { newPlayer, signUp } from "./players";

const text = messages.install.page;
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

test.describe("on an iPhone", () => {
  test.use({ userAgent: IPHONE });

  test("a visitor reads the three steps of the install page", async ({ page }) => {
    await page.goto("/connexion");
    await page.goto("/installer");

    await expect(page.getByRole("heading", { level: 1, name: text.title })).toBeVisible();
    await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(3);
    await page.getByRole("link", { name: text.back }).click();
    await expect(page).toHaveURL(/\/connexion$/);
  });

  test("« Mes rappels » says the app comes first, with the way to install it", async ({ page }) => {
    await page.goto("/connexion?next=/profil/rappels");
    await signUp(page, newPlayer("install-iphone"));
    await page.waitForURL(/\/profil\/rappels$/);
    await allowInstallOffers(page);
    await page.reload();

    const card = page.getByRole("region", { name: messages.install.reminders.title });
    await card.getByRole("link", { name: messages.install.action }).click();
    await expect(page).toHaveURL(/\/installer$/);
  });
});

test.describe("in Instagram's browser", () => {
  test.use({ userAgent: `${IPHONE} Instagram 357.0.0.25.101` });

  test("the install page says how to get out and copy the link", async ({ page }) => {
    await page.goto("/installer");

    await expect(page.getByRole("heading", { level: 1, name: text.inApp.title })).toBeVisible();
    await expect(page.getByRole("button", { name: text.inApp.copy })).toBeVisible();
  });
});

test("the settings row leads to the install page", async ({ page }) => {
  const player = newPlayer("install");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  await page.getByRole("link", { name: messages.settings.open }).click();
  await page.getByRole("link", { name: messages.settings.install }).click();

  await expect(page).toHaveURL(/\/installer$/);
  await expect(page.getByRole("heading", { level: 1, name: text.title })).toBeVisible();
  await page.getByRole("link", { name: text.back }).click();
  await expect(page).toHaveURL(/\/profil\/reglages$/);
});

test("the home card offers the install, and « Plus tard » closes it", async ({ page }) => {
  await page.goto("/connexion?next=/");
  await signUp(page, newPlayer("install-home"));
  await page.waitForURL((url) => url.pathname === "/");
  await allowInstallOffers(page);
  await page.reload();

  const card = page.getByRole("region", { name: messages.install.card.title });
  await expect(card.getByRole("link", { name: messages.install.action })).toBeVisible();
  await card.getByRole("button", { name: messages.install.later }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(card).toHaveCount(0);
});

test.describe("after a first podium", () => {
  const slug = `e2e-install-${Date.now() % 1000000}`;

  const third = () =>
    sql(`select p.p3 from predictions p join events e on e.id = p.event_id
         where e.slug = '${slug}-100m'`);

  test.afterEach(() => deleteCompetition(slug));

  /** The event page of a new device, its first podium picked but not saved. */
  async function pickFirstPodium(page: Page, storageFull = false) {
    comingCompetition(slug);
    sql(`insert into entries (event_id, athlete_id)
         select e.id, a.id from events e,
           (select id from athletes where gender = 'F' order by id limit 4) a
         where e.slug = '${slug}-100m'`);
    await page.goto(`/connexion?next=/epreuves/${slug}-100m`);
    await signUp(page, newPlayer("podium"));
    await page.waitForURL(new RegExp(`/epreuves/${slug}-100m$`));
    await allowInstallOffers(page);
    if (storageFull) await fillStorage(page);
    await page.reload();

    const athletes = page.locator("li > button[aria-pressed]");
    for (const index of [0, 1, 2]) await athletes.nth(index).click();
    return {
      athletes,
      save: page.getByRole("button", { name: messages.prediction.save }),
      sheet: page.getByRole("dialog", { name: messages.install.sheet.title }),
    };
  }

  test("a sheet offers the install once", async ({ page }) => {
    const { save, sheet } = await pickFirstPodium(page);
    await save.click();
    await expect(sheet.getByRole("link", { name: messages.install.action })).toBeVisible();
    await sheet.getByRole("button", { name: messages.install.sheet.done }).click();

    await expect(sheet).toHaveCount(0);
    await page.goto("/");
    await expect(page.getByRole("region", { name: messages.install.card.title })).toHaveCount(0);
  });

  test("on a full storage, the sheet closes and does not open again at the next save", async ({
    page,
  }) => {
    const { athletes, save, sheet } = await pickFirstPodium(page, true);
    await save.click();
    await sheet.getByRole("button", { name: messages.install.later, exact: true }).click();
    await expect(sheet).toHaveCount(0);

    const before = third();
    await athletes.nth(2).click();
    await athletes.nth(3).click();
    await save.click();
    await expect.poll(third).not.toBe(before);
    await expect(sheet).toHaveCount(0);
  });
});
