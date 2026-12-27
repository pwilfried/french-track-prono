import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

test("a new player dresses their hare, leaves without losing the choice, then saves it", async ({
  page,
}) => {
  const player = newPlayer("outfit");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);

  await page.getByRole("link", { name: "Réglages" }).click();
  await page.getByRole("link", { name: /^Ma tenue/ }).click();
  await page.waitForURL(/\/profil\/tenue$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ma tenue");

  // A new player only owns the hare and no laurel: both say how to be won.
  await page.getByRole("tab", { name: "Animal" }).click();
  await page.getByRole("button", { name: "Ours, à gagner" }).click();
  await expect(page.getByText(/marque un point en lancers/)).toBeVisible();
  await page.getByRole("tab", { name: "Accessoire" }).click();
  await page.getByRole("button", { name: "Laurier, à gagner" }).click();
  await expect(page.getByText(/premier d'une ligue d'au moins 4 joueurs/)).toBeVisible();
  await page.getByRole("button", { name: "Lunettes", exact: true }).click();

  await page.getByRole("tab", { name: "Maillot" }).click();
  await page.getByRole("button", { name: "Écharpe" }).click();
  await page
    .getByRole("group", { name: "Couleur du maillot" })
    .getByRole("button", { name: "Rouge" })
    .click();
  await page
    .getByRole("group", { name: "Couleur du motif" })
    .getByRole("button", { name: "Or" })
    .click();
  await page.getByRole("tab", { name: "Numéro" }).click();
  await page.getByRole("textbox", { name: "Numéro" }).fill("7");

  // Nothing overflows at 320 px.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  // Leaving without saving keeps the choice, and says so on the way back.
  await page.getByRole("link", { name: "Retour au profil" }).click();
  await page.waitForURL(/\/profil$/);
  await page.goto("/profil/tenue");
  await expect(page.getByText("Voici ton choix pas encore enregistré.")).toBeVisible();

  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Ta tenue est enregistrée.")).toBeVisible();
  expect(
    sql(`select p.animal || ' ' || p.singlet_pattern || ' ' || p.bib_color || ' ' ||
           p.pattern_color || ' ' || p.bib_number || ' ' || p.accessory
         from profiles p where p.pseudo = '${player.pseudo}'`),
  ).toBe("lievre diag red gold 7 glasses");

  await page.reload();
  await expect(
    page.getByRole("img", { name: "Lièvre en maillot, dossard 7, avec lunettes" }).first(),
  ).toBeVisible();
  await expect(page.getByText("Voici ton choix pas encore enregistré.")).toHaveCount(0);

  // « Au hasard » only draws what the player owns: the hare, never the laurel; the number stays.
  await page.getByRole("button", { name: "Au hasard" }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Ta tenue est enregistrée.")).toBeVisible();
  expect(
    sql(`select animal || ' ' || bib_number || ' ' || (accessory <> 'laurel')
         from profiles where pseudo = '${player.pseudo}'`),
  ).toBe("lievre 7 true");

  sql(`delete from auth.users where email = '${player.email}'`, { idempotent: true });
});
