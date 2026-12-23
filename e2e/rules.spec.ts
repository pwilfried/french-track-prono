import { expect, test } from "./fixtures";

test("a visitor opens « Comment jouer » from the home page and reads the scale", async ({
  page,
}) => {
  await page.goto("/");
  // The third step of « Comment ça marche » reads its points from the scale (#439).
  await expect(
    page.getByText(/\d+ points? par athlète à la bonne place, \d+ pour le podium parfait/),
  ).toBeVisible();
  await page.getByRole("link", { name: "Toutes les règles" }).click();

  await expect(page).toHaveURL(/\/regles$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comment jouer");
  await expect(page.getByRole("heading", { level: 2, name: "Pour aller plus loin" })).toBeVisible();
  await expect(
    page.getByText(/\d+ points? pour chaque bonne place, et \d+ de bonus/),
  ).toBeVisible();

  // Each folded block opens by its title, and « Autre athlète » is still explained.
  for (const title of ["Les cotes", "Les perfs", "Le coup de flair", "Les jokers de ligue"]) {
    await expect(page.getByRole("group").filter({ hasText: title }).first()).toBeVisible();
  }
  await page.getByText("Les cotes", { exact: true }).click();
  await expect(page.getByText(/« Autre athlète » est juste/)).toBeVisible();

  // A link to a block opens it.
  await page.goto("/regles#faq");
  await expect(page.getByText(/Faut-il une ligue pour jouer/)).toBeVisible();
});

test("a visitor reads the Manager tab of « Comment jouer » at its own address", async ({
  page,
}) => {
  await page.goto("/regles");
  const tabs = page.getByRole("navigation", { name: "Choisis un jeu" });
  await expect(tabs.getByRole("link", { name: "Les pronos" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await tabs.getByRole("link", { name: "Le Manager" }).click();

  await expect(page).toHaveURL(/\/regles\/manager$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comment jouer");
  await expect(tabs.getByRole("link", { name: "Le Manager" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The three steps read the rules in force: budget, places per family, duels.
  await expect(page.getByText(/Tu as \d+ crédits? pour recruter/)).toBeVisible();
  await expect(page.getByText(/titulaires sur le stade/)).toBeVisible();
  await expect(page.getByText(/victoire 3 points, nul 1, défaite 0/)).toBeVisible();

  // A folded block opens by its title and holds the bonus table of the league sheet.
  await page.getByText("Les points d'un athlète", { exact: true }).click();
  await expect(page.getByRole("table")).toBeVisible();
  await page.goto("/regles/manager#substitutes");
  await expect(page.getByText(/Remplacement tactique \(T\)/)).toBeVisible();
});
