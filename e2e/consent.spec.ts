import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

// #1341: a new version of the texts blocks the game until the player accepts it.
test("a player whose accepted texts are out of date accepts the new rules before playing on", async ({
  page,
}) => {
  const player = newPlayer("consent");
  await page.goto("/connexion");
  await signUp(page, player);
  const me = `(select id from auth.users where email = '${player.email}')`;
  expect(sql(`select count(*) from consents where user_id = ${me}`)).toBe("2");

  // The texts change: what the player accepted is now an older version.
  sql(`update consents set version = '2020-01-01' where user_id = ${me}`);

  await page.goto("/ligues");
  await page.waitForURL(/\/nouvelles-regles\?next=%2Fligues$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nos règles ont changé");
  // Every page of the game leads back here until accepted; the texts stay readable.
  await page.goto("/profil");
  await page.waitForURL(/\/nouvelles-regles/);
  await page.goto("/conditions-utilisation");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Conditions d'utilisation");
  await page.goto("/nouvelles-regles?next=%2Fligues");
  await expect(
    page.getByRole("link", { name: "Je refuse : supprimer mon compte" }),
  ).toHaveAttribute("href", "/profil/supprimer");

  const accept = page.getByRole("button", { name: "J'accepte et je joue" });
  await expect(accept).toBeDisabled();
  await page.getByRole("checkbox", { name: "J'ai lu et j'accepte les nouvelles règles." }).check();
  await accept.click();
  await page.waitForURL(/\/ligues$/);

  // The new versions are added; the old ones stay, as proof.
  expect(sql(`select count(*) from consents where user_id = ${me}`)).toBe("4");
  await page.goto("/profil/consentements");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mes consentements");
  await expect(page.getByText("À jour")).toHaveCount(2);
  await expect(page.getByText(/^Acceptées le /)).toBeVisible();

  // Back: the page asked for, not the old redirect to the new rules, which looped (#3041).
  await page.goBack();
  await expect(page).toHaveURL(/\/ligues$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  sql(`delete from auth.users where email = '${player.email}'`, { idempotent: true });
});

test("a player who joined before the consents were kept accepts them once", async ({ page }) => {
  const player = newPlayer("consent-old");
  await page.goto("/connexion");
  await signUp(page, player);
  const me = `(select id from auth.users where email = '${player.email}')`;
  sql(`delete from consents where user_id = ${me}`, { idempotent: true });

  await page.goto("/");
  await page.waitForURL(/\/nouvelles-regles/);
  await page.getByRole("checkbox", { name: "J'ai lu et j'accepte les nouvelles règles." }).check();
  await page.getByRole("button", { name: "J'accepte et je joue" }).click();
  await page.waitForURL((url) => url.pathname === "/");

  // Once is enough.
  await page.goto("/profil");
  await expect(page).toHaveURL(/\/profil$/);

  // Back to the home, not to the browser's « too many redirects » (#3041).
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  sql(`delete from auth.users where email = '${player.email}'`, { idempotent: true });
});
