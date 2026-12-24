import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

// #1349: a player sends an idea from the app, an admin marks it done, the player reads the reply.
test("a player sends a suggestion, an admin marks it done with a reply, the player reads it", async ({
  page,
}) => {
  const player = newPlayer("idea");
  await page.goto("/connexion");
  await signUp(page, player);
  const message = `Un classement par club dans chaque ligue ${Date.now() % 1000000}`;

  // The footer opens the form with the page the player is on.
  await page.goto("/ligues");
  await expect(
    page.getByRole("contentinfo").getByRole("link", { name: "Une idée pour l'app ? Dis-le-nous" }),
  ).toHaveAttribute("href", "/profil/idee?depuis=%2Fligues");

  // Réglages › Appli › « Une idée pour l'app ? ».
  await page.goto("/profil/reglages");
  await page.getByRole("link", { name: "Une idée pour l'app ?", exact: true }).click();
  await page.waitForURL(/\/profil\/idee$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Une idée pour l'app ?");
  await expect(page.getByRole("link", { name: "Retour aux réglages" })).toBeVisible();
  await page.getByText("Bug", { exact: true }).click();
  await page.getByLabel("Ton message").fill(message);
  await page.getByRole("button", { name: "Changer" }).click();
  await page.getByLabel("Page concernée").fill("/ligues");
  await page.getByRole("button", { name: "Envoyer" }).click();
  await expect(page.getByRole("heading", { name: "Merci, c'est parti !" })).toBeVisible();

  await page.getByRole("link", { name: "Voir mes suggestions" }).click();
  await page.waitForURL(/\/profil\/suggestions$/);
  const card = page.getByRole("listitem").filter({ hasText: message });
  await expect(card).toContainText("Bug");
  await expect(card.getByLabel("Étape : Reçue")).toBeVisible();
  await expect(page.getByText("1 envoyée, tu peux encore en envoyer 4 aujourd'hui")).toBeVisible();

  // The player becomes an admin: the inbox lists the suggestion, received.
  sql(`update profiles set is_admin = true where pseudo = '${player.pseudo}'`);
  await passSecondFactor(page);
  await page.goto("/admin/idees?statut=received");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Boîte à idées");
  const item = page.getByRole("listitem").filter({ hasText: message });
  await expect(item).toContainText(player.pseudo);
  await expect(item).toContainText("Page : /ligues");
  await item.getByLabel("Nouveau statut").selectOption("done");
  await item.getByLabel("Réponse au joueur (facultatif, 280 car.)").fill("C'est en ligne !");
  await item.getByRole("button", { name: /^Enregistrer/ }).click();
  await page.waitForURL(/enregistre=/);
  await expect(page.getByRole("status").filter({ hasText: "Statut enregistré." })).toBeVisible();

  // The change is kept in the history.
  await page.goto("/admin/historique");
  await expect(page.getByText("Suggestion traitée").first()).toBeVisible();

  // The player reads the status and the reply.
  await page.goto("/profil/suggestions");
  const done = page.getByRole("listitem").filter({ hasText: message });
  await expect(done.getByLabel("Étape : Faite")).toBeVisible();
  await expect(done).toContainText("Réponse de l'équipe FrenchTrack");
  await expect(done).toContainText("C'est en ligne !");

  sql(`delete from auth.users where email = '${player.email}'`);
});
