import { expect, test } from "./fixtures";

import { comingCompetition, deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

/**
 * #1201: the admin of a predictions league closes it (a confirmation first), it moves to
 * « Ligues terminées » in read only, and the admin reopens it in the same season.
 */
test("the admin closes a league, then reopens it", async ({ page }) => {
  const owner = newPlayer("closure-own");
  const competition = comingCompetition(`e2e-closure-${Date.now() % 1000000}`);

  await page.goto(`/ligues/creer?competition=${competition}`);
  await signUp(page, owner);
  await page.waitForURL(/\/ligues\/creer/);
  await page.getByLabel("Nom de la ligue").fill("Les Clôturés E2E");
  await page.getByRole("button", { name: "Créer la ligue" }).click();
  await expect(page.getByText("Ligue créée", { exact: true })).toBeVisible();
  const leagueUrl = page.url().split("?")[0]!;

  // « Annuler » keeps the league open; « Clôturer » asks, then closes it.
  await page.goto(`${leagueUrl}?onglet=classement`);
  await page.getByRole("button", { name: "Clôturer la ligue" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Le classement sera figé");
  await page.getByRole("button", { name: "Annuler" }).click();
  await page.getByRole("button", { name: "Clôturer la ligue" }).click();
  await page.getByRole("button", { name: "Clôturer", exact: true }).click();
  await expect(page.getByText("Ligue terminée")).toBeVisible();
  await expect(page.getByText("Ligue clôturée.")).toBeVisible();

  // It is listed with the finished leagues.
  await page.goto("/ligues");
  // The group is folded: the closed league stays hidden until it is opened.
  await expect(page.getByText("Les Clôturés E2E")).toBeHidden();
  await page.getByRole("button", { name: /^Terminées \(\d+\)/ }).click();
  await expect(page.getByText("Les Clôturés E2E")).toBeVisible();

  // Reopened in the same season: the banner goes.
  await page.goto(`${leagueUrl}?onglet=classement`);
  await page.getByRole("button", { name: "Rouvrir la ligue" }).click();
  await page.getByRole("button", { name: "Rouvrir la ligue" }).last().click();
  await expect(page.getByText("Ligue terminée")).toBeHidden();

  deleteCompetition(competition);
});
