import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("an admin previews a push, sends a test, then cancels the send within its delay", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const player = newPlayer("push");
  await page.goto("/connexion");
  await signUp(page, player);
  const id = sql(`select id from auth.users where email = '${player.email}'`);
  // A device, so that the admin is among the players reached.
  const endpoint = `https://push.example.test/${id}`;
  sql(
    `insert into push_subscriptions (endpoint, user_id, p256dh, auth) values ('${endpoint}', '${id}', 'k', 'a')`,
  );
  // The daily free send is shared by the whole database: start from a day with none used.
  sql(`delete from admin_pushes`);
  sql(`update profiles set is_admin = true where id = '${id}'`);
  await passSecondFactor(page);

  try {
    await page.goto("/admin/communaute/push");
    await expect(page.getByText(/1 envoi libre aujourd'hui sur 1/)).toBeVisible();
    await page.getByRole("textbox", { name: /^Titre/ }).fill("Finale ce soir");
    await page.getByRole("textbox", { name: /^Message/ }).fill("Les pronos ferment à 21 h");
    await expect(page.getByRole("figure", { name: "Aperçu sur l'écran verrouillé" })).toContainText(
      "Finale ce soir",
    );
    await expect(page.getByText(/joueurs? touchés?/)).toBeVisible();

    await page.getByRole("button", { name: "M'envoyer un test d'abord" }).click();
    await expect(page.getByText("Test envoyé sur tes appareils.")).toBeVisible();

    await page.getByRole("button", { name: /^Envoyer à \d+ joueurs?$/ }).click();
    await expect(page.getByText(/La notification part dans \d+ s\./)).toBeVisible();
    await page.getByRole("button", { name: "Annuler l'envoi" }).click();
    await expect(page.getByText("Envoi annulé. Rien n'est parti.")).toBeVisible();
    expect(
      sql(
        `select count(*) from admin_pushes where cancelled_at is not null and title = 'Finale ce soir'`,
      ),
    ).toBe("1");
  } finally {
    sql(`delete from admin_pushes where title = 'Finale ce soir'`);
    sql(`delete from push_subscriptions where endpoint = '${endpoint}'`);
    sql(`update profiles set is_admin = false where id = '${id}'`);
  }
});
