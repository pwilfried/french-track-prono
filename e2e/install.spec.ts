import { messages } from "../src/app/messages.fr";
import { expect, test } from "./fixtures";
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
