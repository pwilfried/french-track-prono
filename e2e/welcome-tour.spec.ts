import { expect, test } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

// #1340: the welcome tour, right after the profile, once; « Revoir la visite » shows it again.
test("a new player sees the welcome tour once, and can replay it from the settings", async ({
  page,
}) => {
  // Sign-up, then a server action and a redirect: the pre-production can take over a minute.
  test.slow();
  const player = newPlayer("tour");
  await page.goto("/connexion");
  await signUp(page, player, { keepTour: true });

  // Full screen: five cards, « Passer » on each, no navigation of the app around it.
  const tour = page.getByRole("region", { name: "Visite de bienvenue" });
  await expect(tour).toBeVisible();
  await expect(page.getByRole("navigation", { name: /principale/i })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Devine le podium de chaque finale" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Suivant" }).click();
  await expect(page.getByRole("heading", { name: "Ton prono en 3 touches" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "Joue entre potes" })).toBeVisible();
  await page.getByRole("button", { name: "Carte précédente" }).click();
  await expect(page.getByRole("heading", { name: "Ton prono en 3 touches" })).toBeVisible();

  // « Passer » leaves for the home, and the tour is marked as seen in the player's details.
  await page.getByRole("button", { name: "Passer la visite" }).click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 90_000 });
  const profile = `(select id from profiles where pseudo = '${player.pseudo}')`;
  expect(
    sql(`select count(*) from player_details
         where profile_id = ${profile} and welcome_tour_seen_at is not null`),
  ).toBe("1");

  // It does not come back.
  await page.goto("/visite");
  await page.waitForURL((url) => url.pathname === "/");
  await expect(tour).toHaveCount(0);

  // « Revoir la visite » in ⚙️ Réglages › Appli shows it again, and « Passer » goes back there.
  await page.goto("/profil/reglages");
  await page.getByRole("link", { name: "👋 Revoir la visite" }).click();
  await expect(tour).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Devine le podium de chaque finale" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Passer la visite" }).click();
  await page.waitForURL(/\/profil\/reglages$/);
});
