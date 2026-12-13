import { expect, test } from "@playwright/test";

import { onPreprod, sql } from "../src/infra/contract/database";
import { messages } from "../src/app/messages.fr";
import { clearMailbox, latestCodeFromMailbox } from "../src/infra/contract/mailbox";
import { newPlayer, signIn, signUp } from "./players";

test("a player changes pseudo and club, then signs in with a new address", async ({ page }) => {
  // The code of an e-mail change is only read in the local mailbox: no admin API gives it (#695).
  test.skip(onPreprod(), "e-mail change code not readable in pre-production");
  const player = newPlayer("edit");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);

  // The profile opens from the pseudo and bib of the header, on every page (#471).
  const bar = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(bar.getByRole("link")).toHaveCount(5);
  await expect(bar.getByRole("link", { name: "Profil" })).toHaveCount(0);
  await page.goto("/competitions");
  await page.getByRole("banner").getByRole("link", { name: "Mon profil", exact: true }).click();
  await page.waitForURL(/\/profil$/);

  // Pseudo and club
  await page.getByRole("link", { name: "Réglages" }).click();
  await page.getByRole("link", { name: /^Pseudo et dossard/ }).click();
  await page.waitForURL(/\/profil\/modifier$/);
  const pseudo = `Nouveau ${player.pseudo.slice(-6)}`;
  await page.getByLabel("Pseudo", { exact: true }).fill(pseudo);
  await page.getByLabel("Cherche ton club").fill("songeville");
  await page.getByRole("button", { name: /Stade Imaginaire Athlétisme/ }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForURL(/\/profil\?enregistre=1$/);
  await expect(page.getByText("Ton profil est à jour.")).toBeVisible();
  await expect(page.getByText(pseudo).first()).toBeVisible();
  // The club also shows in the header (validated clubs) and the club ranking: check the settings.
  await page.getByRole("link", { name: "Réglages" }).click();
  await expect(
    page.getByRole("region", { name: "Compte" }).getByText("Stade Imaginaire Athlétisme"),
  ).toBeVisible();

  // Bib: a number on the keypad and a colour, previewed, then shown on the profile
  await page.getByRole("link", { name: /^Pseudo et dossard/ }).click();
  await expect(page.getByLabel("Numéro", { exact: true })).toHaveAttribute("inputmode", "numeric");
  // The field takes 3 digits at most (1000 cannot be typed): a leading zero is the wrong case.
  await page.getByLabel("Numéro", { exact: true }).fill("007");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("de 0 à 999");
  await page.getByLabel("Numéro", { exact: true }).fill("7");
  await page
    .locator("label", { has: page.getByRole("radio", { name: "Or", exact: true }) })
    .click();
  await expect(page.getByRole("img", { name: /^Dossard 7,/ })).toBeVisible();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForURL(/\/profil\?enregistre=1$/);
  // The profile header (#768): the animal, then the bib chip next to the pseudo.
  await expect(
    page.getByRole("region", { name: pseudo }).locator('[data-band="gold"]'),
  ).toBeAttached();
  await expect(
    page.getByRole("region", { name: pseudo }).getByRole("img", { name: "Dossard 7" }),
  ).toBeVisible();
  expect(
    sql(`select bib_number || ' ' || bib_color from profiles where pseudo = '${pseudo}'`),
  ).toBe("7 gold");

  // A banned pseudo is refused
  await page.getByRole("link", { name: "Réglages" }).click();
  await page.getByRole("link", { name: /^Pseudo et dossard/ }).click();
  await page.getByLabel("Pseudo", { exact: true }).fill("SuperConnard");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("pseudo n'est pas possible");
  await page.getByRole("link", { name: "Annuler" }).click();

  // New sign-in address: a code from the current address, then one from the new one (#1278)
  const moved = `moved-${player.email}`;
  await clearMailbox(moved);
  await clearMailbox(player.email);
  await page.getByRole("link", { name: /^E-mail/ }).click();
  await page.getByLabel("Ta nouvelle adresse").fill(moved);
  await page.getByRole("button", { name: "Recevoir les codes" }).click();
  await page
    .getByLabel("Code reçu sur ton adresse actuelle")
    .fill(await latestCodeFromMailbox(player.email));
  await page.getByRole("button", { name: "Valider ce code" }).click();
  await page
    .getByLabel("Code reçu sur ta nouvelle adresse")
    .fill(await latestCodeFromMailbox(moved));
  await page.getByRole("button", { name: "Confirmer ma nouvelle adresse" }).click();
  await page.waitForURL(/\/profil\?email=1$/);
  await expect(page.getByText(messages.changeEmail.done)).toBeVisible();

  // Signs out, then back in with the new address: same player
  await page.getByRole("link", { name: "Réglages" }).click();
  await expect(page.getByText(moved)).toBeVisible();
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await page.goto("/profil");
  await page.waitForURL(/\/connexion/);
  await signIn(page, moved);
  await page.waitForURL(/\/profil$/);
  await expect(page.getByText(pseudo).first()).toBeVisible();
});
