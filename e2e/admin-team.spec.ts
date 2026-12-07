import { expect, test } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { openAdminSection, passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

// #1297: the owner gives the back-office to a player, who waits for their second factor, then
// takes it back; each change is a security line of the admin log.
test("the owner adds a player to the admin team, then removes them", async ({ page, browser }) => {
  const owner = newPlayer("own");
  const candidate = newPlayer("cand");
  const candidatePage = await (await browser.newContext()).newPage();
  await candidatePage.goto("/connexion");
  await signUp(candidatePage, candidate);

  await page.goto("/connexion");
  await signUp(page, owner);
  // There is one owner at most: this test's owner for the time of the test, then the one before.
  const previousOwner = sql(`select id from profiles where is_owner`);
  sql(`update profiles set is_owner = false where is_owner;
    update profiles set is_admin = true, is_owner = true where pseudo = '${owner.pseudo}'`);
  try {
    await passSecondFactor(page);
    await openAdminSection(page, "🔐 Équipe admin");
    await expect(page.getByRole("heading", { name: "🔐 Équipe admin" })).toBeVisible();
    await expect(page.getByText("Propriétaire", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "+ Ajouter un admin" }).click();
    const sheet = page.getByRole("dialog", { name: "Ajouter un admin" });
    await sheet.getByLabel("Pseudo du joueur").fill(candidate.pseudo);
    await expect(sheet.getByText("Ne donne ce rôle qu'à une personne de confiance.")).toBeVisible();
    await sheet.getByLabel("Je confirme donner l'accès au back-office").check();
    await sheet.getByRole("button", { name: "Ajouter", exact: true }).click();

    await expect(
      page.getByRole("status").filter({ hasText: `${candidate.pseudo} est admin` }),
    ).toBeVisible();
    const row = page.getByRole("listitem").filter({ hasText: candidate.pseudo });
    await expect(row.getByText("En attente")).toBeVisible();

    await row.getByRole("button", { name: `Retirer ${candidate.pseudo}` }).click();
    await page
      .getByRole("dialog", { name: `Retirer ${candidate.pseudo} de l'équipe ?` })
      .getByRole("button", { name: "Retirer", exact: true })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: `${candidate.pseudo} n'est plus admin` }),
    ).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: candidate.pseudo })).toHaveCount(0);

    expect(
      sql(`select count(*) from admin_actions a join profiles p
        on p.id::text = a.payload ->> 'user_id'
        where p.pseudo = '${candidate.pseudo}' and a.action in ('add_admin', 'remove_admin')`),
    ).toBe("2");
  } finally {
    sql(`delete from auth.users where email in ('${owner.email}', '${candidate.email}')`);
    if (previousOwner) {
      sql(`update profiles set is_owner = true where id = '${previousOwner}' and is_admin`);
    }
  }
});
