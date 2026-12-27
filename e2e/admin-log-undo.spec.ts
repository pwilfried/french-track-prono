import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

const markNear = () => sql("select value from scoring_rules where key = 'mark_near'");
let before: string;

test.beforeEach(() => {
  before = markNear();
});

test.afterEach(() => {
  sql(`update scoring_rules set value = ${before} where key = 'mark_near'`);
});

test("an admin undoes a change of the scale from the log, and the undo is a line of its own", async ({
  page,
}) => {
  const player = newPlayer("historique");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  const adminId = sql(`select id from auth.users where email = '${player.email}'`);
  sql(`update profiles set is_admin = true where id = '${adminId}'`);
  await passSecondFactor(page);

  // A value that no other test changes, saved without an announcement.
  await page.goto("/admin/bareme");
  await page
    .getByRole("button", { name: "Augmenter : Perf dans le double de la tolérance" })
    .click();
  await page.getByRole("link", { name: "Vérifier" }).click();
  await page.getByRole("switch", { name: "Prévenir les joueurs" }).click();
  await page.getByRole("button", { name: /^Enregistrer/ }).click();
  await expect(page.getByText("Avant et après sont notés dans l'Historique.")).toBeVisible();

  await page.goto(`/admin/historique?admin=${adminId}`);
  await expect(
    page.getByText("Toutes les actions des admins. Aucune ligne ne peut être modifiée ni effacée."),
  ).toBeVisible();
  const lines = page.getByRole("list", { name: "Actions" }).getByRole("listitem");
  // Their sign-in (second factor passed) is a line of its own, the scale change comes above it.
  await expect(lines).toHaveCount(2);
  await expect(lines.first()).toContainText("Barème modifié");
  await expect(lines.first()).toContainText(player.pseudo);
  await expect(lines.nth(1)).toContainText("Connexion admin");

  // Only their own lines: the sign-in is the one security event.
  await page
    .getByRole("navigation", { name: "Type d'action" })
    .getByRole("link", { name: "Sécurité" })
    .click();
  await expect(lines).toHaveCount(1);
  await expect(lines.first()).toContainText("Connexion admin");
  await page
    .getByRole("navigation", { name: "Type d'action" })
    .getByRole("link", { name: "Réglages" })
    .click();
  await expect(lines).toHaveCount(1);

  await lines
    .first()
    .getByRole("button", { name: /^Annuler : Barème modifié/ })
    .click();
  await expect(page.locator("main").getByRole("status")).toContainText("Action annulée.");
  await expect(lines).toHaveCount(2);
  await expect(lines.first()).toContainText("Annulation · Barème modifié");
  await expect(lines.nth(1)).toContainText("Annulée");
  expect(markNear()).toBe(before);
  // The undone line cannot be undone again; the undo itself can.
  await expect(lines.nth(1).getByRole("button", { name: /^Annuler/ })).toHaveCount(0);
  await expect(lines.first().getByRole("button", { name: /^Annuler/ })).toBeVisible();

  sql(`delete from auth.users where id = '${adminId}'`);
});
