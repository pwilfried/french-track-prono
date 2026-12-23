import { expect, test } from "./fixtures";

import { newPlayer, signUp } from "./players";

test("a visitor opens the Leagues tab, sees what it is with an example, and signs in to it", async ({
  page,
}) => {
  await page.goto("/ligues");
  await expect(page).toHaveURL(/\/ligues$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ligues");
  await expect(page.locator("main")).toContainText("Crée une ligue entre amis");
  const example = page.getByRole("figure", { name: "Les copains du stade" });
  await expect(example).toContainText("Exemple");
  await expect(example.getByRole("listitem")).toHaveCount(3);

  const signIn = page.locator("main").getByRole("link", { name: "Jouer gratuitement" });
  await expect(signIn).toHaveAttribute("href", "/connexion?next=%2Fligues");
  await signIn.click();
  await signUp(page, newPlayer("teaser-leagues"));
  await page.waitForURL(/\/ligues$/);
  await expect(page.getByRole("link", { name: "Créer une ligue" })).toBeVisible();
});

test("a visitor opens the Manager tab, sees what it is with an example, and signs in to it", async ({
  page,
}) => {
  await page.goto("/manager");
  await expect(page).toHaveURL(/\/manager$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("French Track Manager");
  await expect(page.locator("main")).toContainText("Recrute tes athlètes, aligne ton équipe");
  // The stadium of #2099, with a made-up team.
  const example = page.getByRole("figure", { name: "Ton équipe" });
  await expect(example).toContainText("Exemple");
  await expect(example.getByRole("article")).toHaveCount(6);
  await expect(example).toContainText("Victoire contre Grand Lièvre");

  const signIn = page.locator("main").getByRole("link", { name: "Jouer gratuitement" });
  await expect(signIn).toHaveAttribute("href", "/connexion?next=%2Fmanager");
  await signIn.click();
  await signUp(page, newPlayer("teaser-manager"));
  await page.waitForURL(/\/manager$/);
  await page.getByRole("dialog").getByRole("button", { name: "Passer la présentation" }).click();
  await expect(page.getByRole("link", { name: "Rejoindre avec un code" })).toBeVisible();
});
