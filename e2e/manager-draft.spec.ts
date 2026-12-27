import { expect } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { chooseSeason, createLeague, test } from "./manager-season";
import { skipFirstMercatoGuide } from "./first-mercato";
import { newPlayer, signUp } from "./players";

test("a player prepares a draft before the launch, then validates it as their round 1 bids", async ({
  browser,
  season,
}) => {
  test.slow();
  const tag = `${Date.now() % 1000000}`;
  const league = `Brouillons ${tag}`;
  const first = `Brouillon Une ${tag}`;
  const second = `Brouillon Deux ${tag}`;
  // Slugs ci/preprod/cleanup-e2e.sql knows, should the test leave them behind.
  const slugs = [`e2e-enchere-brouillon-une-${tag}`, `e2e-enchere-brouillon-deux-${tag}`];
  for (const [slug, name, price] of [
    [slugs[0], first, 20],
    [slugs[1], second, 10],
  ] as const) {
    sql(`insert into athletes (slug, name, country_code, gender, manager_price)
         values ('${slug}', '${name}', 'FRA', 'F', ${price})`);
    sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
         select id, '100 m', true from athletes where slug = '${slug}'`);
  }
  const creatorPage = await (await browser.newContext()).newPage();
  const playerPage = await (await browser.newContext()).newPage();
  await skipFirstMercatoGuide(creatorPage);
  await skipFirstMercatoGuide(playerPage);

  try {
    await creatorPage.goto("/manager/creer");
    await signUp(creatorPage, newPlayer("draft-owner"));
    await creatorPage.waitForURL(/\/manager\/creer$/);
    await creatorPage.getByLabel("Nom de la ligue").fill(league);
    await chooseSeason(creatorPage, season);
    await createLeague(creatorPage);
    await expect(creatorPage.getByRole("heading", { level: 1 })).toHaveText(league);
    const id = sql(`select id from manager_leagues where name = '${league}'`);
    const code = sql(`select invite_code from manager_leagues where id = '${id}'`);
    await playerPage.goto("/connexion?next=/manager");
    await signUp(playerPage, newPlayer("draft-player"));
    await playerPage.waitForURL(/\/manager$/);
    await playerPage.goto(`/manager/rejoindre?code=${code}`);
    await playerPage.getByRole("button", { name: "Rejoindre la ligue" }).click();
    await expect(playerPage.getByRole("heading", { level: 1 })).toHaveText(league);

    // Before the launch: the catalogue keeps a draft.
    const catalogue = `/manager/${id}/catalogue?q=${tag}`;
    await playerPage.goto(catalogue);
    const draft = playerPage.getByRole("region", { name: "Mon brouillon" });
    await expect(draft).toContainText("Mercato pas encore ouvert : ton brouillon est gardé.");
    await expect(playerPage.getByRole("button", { name: "Enchérir" })).toHaveCount(0);
    const firstCard = playerPage.getByRole("article", { name: first });
    await firstCard.getByRole("button", { name: `Préparer une offre sur ${first}` }).click();
    await firstCard.getByLabel(`Mon brouillon sur ${first}, en crédits`).fill("25");
    await firstCard.getByRole("button", { name: "Valider", exact: true }).click();
    await expect(firstCard.getByRole("status")).toBeVisible();
    await firstCard.getByRole("button", { name: "Fermer" }).click();
    await expect(firstCard).toContainText("Mon brouillon : 25 cr.");
    const secondCard = playerPage.getByRole("article", { name: second });
    await secondCard.getByRole("button", { name: `Préparer une offre sur ${second}` }).click();
    await secondCard.getByRole("button", { name: "Valider", exact: true }).click();
    await expect(secondCard.getByRole("status")).toBeVisible();
    await secondCard.getByRole("button", { name: "Fermer" }).click();
    await expect(secondCard).toContainText("Mon brouillon : 10 cr.");
    await expect(draft).toContainText(first);
    await expect(draft).toContainText(second);

    // Two more friends make the league full; the creator launches the mercato.
    for (const friend of ["draft-friend-a", "draft-friend-b"]) {
      const page = await (await browser.newContext()).newPage();
      await page.goto("/connexion?next=/manager");
      await signUp(page, newPlayer(friend));
      await page.waitForURL(/\/manager$/);
      await page.goto(`/manager/rejoindre?code=${code}`);
      await page.getByRole("button", { name: "Rejoindre la ligue" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(league);
      await page.context().close();
    }
    await creatorPage.reload();
    await creatorPage.getByRole("button", { name: "Lancer le mercato maintenant" }).click();
    await creatorPage.waitForURL(/\/catalogue$/);

    // Round 1: the draft is still a draft, filled in; no bid yet.
    await playerPage.goto(catalogue);
    await expect(draft).toContainText("Ton brouillon t'attend");
    const budget = playerPage.getByRole("region", { name: "Mon budget" });
    await expect(budget).toContainText("Aucune offre pour l'instant.");
    await draft.getByRole("button", { name: `Modifier mon brouillon sur ${first}` }).click();
    await draft.getByLabel(`Mon brouillon sur ${first}, en crédits`).fill("30");
    await draft.getByRole("button", { name: "Valider", exact: true }).click();
    await expect(draft.getByRole("status")).toBeVisible();
    await draft.getByRole("button", { name: "Fermer" }).click();
    await expect(draft).toContainText("Mon brouillon : 30 cr.");

    // One action makes it the bids of round 1.
    await draft.getByRole("button", { name: "Valider mon brouillon" }).click();
    await playerPage.waitForURL(/brouillon=valide/);
    await expect(
      playerPage.getByRole("status").filter({ hasText: "Brouillon validé" }),
    ).toBeVisible();
    await expect(draft).toHaveCount(0);
    const bids = budget.getByRole("list", { name: "Mes offres" });
    await expect(bids.getByRole("listitem")).toHaveCount(2);
    await expect(bids).toContainText(`${first}30 cr.`);
    await expect(bids).toContainText(`${second}10 cr.`);
    await expect(firstCard).toContainText("Mon offre : 30 cr.");
  } finally {
    sql(`delete from manager_leagues where name = '${league}'`);
    sql(`delete from athletes where slug in ('${slugs[0]}', '${slugs[1]}')`);
  }
});
