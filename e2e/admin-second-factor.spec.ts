import { expect, test } from "./fixtures";

import { totpCode } from "../src/infra/contract/totp";
import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signIn, signUp } from "./players";

// #1296: the back-office asks for a code from an authenticator app on top of the e-mail code.
test("an admin without a second factor sets up their app, then reaches the dashboard", async ({
  page,
}) => {
  const admin = newPlayer("2fa");
  await page.goto("/connexion");
  await signUp(page, admin);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);

  // Signed in with the e-mail code only: sent to the set-up, not to the back-office.
  await page.goto("/admin/joueurs");
  await page.waitForURL(/\/admin\/securite$/);
  await expect(page.getByRole("heading", { name: "Double vérification" })).toBeVisible();
  await page.getByRole("button", { name: "Afficher mon QR code" }).click();
  await expect(
    page.getByRole("img", { name: "QR code à scanner avec ton appli d'authentification" }),
  ).toBeVisible();
  const key = (await page.getByTestId("second-factor-secret").innerText()).trim();

  // A wrong code keeps the QR code on screen and says why.
  const right = totpCode(key);
  await page.getByLabel("Code de l'appli").fill(right === "000000" ? "111111" : "000000");
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page.getByText("Ce code ne marche pas.", { exact: false })).toBeVisible();
  await expect(page.getByTestId("second-factor-secret")).toHaveText(key);

  await page.getByLabel("Code de l'appli").fill(totpCode(key));
  await page.getByRole("button", { name: "Valider" }).click();
  await page.waitForURL(/\/admin\/tableau-de-bord$/);
  await expect(page.getByRole("heading", { name: `Salut ${admin.pseudo}` })).toBeVisible();

  // Signed in again: the e-mail code is not enough, the app's code is asked.
  await page.context().clearCookies();
  await page.goto("/connexion?next=/admin/joueurs");
  await signIn(page, admin.email);
  await page.waitForURL(/\/admin\/securite$/);
  await expect(page.getByRole("button", { name: "Afficher mon QR code" })).toHaveCount(0);
  await page.getByLabel("Code de l'appli").fill(totpCode(key));
  await page.getByRole("button", { name: "Valider" }).click();
  await page.waitForURL(/\/admin\/tableau-de-bord$/);

  sql(`delete from auth.users where email = '${admin.email}'`, { idempotent: true });
});

test("a player who is not an admin finds no back-office page", async ({ page }) => {
  const player = newPlayer("2fp");
  await page.goto("/connexion");
  await signUp(page, player);
  expect((await page.goto("/admin/securite"))?.status()).toBe(404);
  // Break check v0.46.2 (#1590): the competitions list and the Manager computations too.
  for (const path of ["/admin/competitions", "/admin/manager/points"]) {
    expect((await page.goto(path))?.status(), path).toBe(404);
  }
  sql(`delete from auth.users where email = '${player.email}'`, { idempotent: true });
});

// The helper the other back-office tests use.
test("passSecondFactor opens the back-office to a new admin", async ({ page }) => {
  const admin = newPlayer("2fh");
  await page.goto("/connexion");
  await signUp(page, admin);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);
  await page.goto("/admin/joueurs");
  await expect(page).toHaveURL(/\/admin\/joueurs$/);
  sql(`delete from auth.users where email = '${admin.email}'`, { idempotent: true });
});
