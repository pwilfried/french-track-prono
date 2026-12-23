import { expect } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { chooseSeason, createLeague, test } from "./manager-season";
import { newPlayer, signUp } from "./players";

test("the creator changes the players and the competitions before the mercato, and sees the league go to a single round", async ({
  browser,
  season,
}) => {
  test.slow();
  const league = `Retraits ${Date.now() % 1000000}`;
  const creatorPage = await (await browser.newContext()).newPage();

  await creatorPage.goto("/manager/creer");
  await signUp(creatorPage, newPlayer("mgr-edit"));
  await creatorPage.waitForURL(/\/manager\/creer$/);
  await creatorPage.getByLabel("Nom de la ligue").fill(league);
  await creatorPage.getByRole("radio", { name: "6 joueurs" }).check();
  await chooseSeason(creatorPage, season, 10);
  await expect(creatorPage.getByText("10 compétitions, 6 joueurs, aller-retour")).toBeVisible();
  await createLeague(creatorPage);
  await expect(creatorPage.getByRole("heading", { level: 1 })).toHaveText(league);
  await expect(creatorPage.getByText("1 / 6 participants, Privée")).toBeVisible();
  const format = creatorPage.getByRole("region", { name: "Format de la saison" });
  await expect(format.getByText("Aller-retour")).toBeVisible();

  // The creator takes 1 competition off, then saves: 9 are too few for a home-and-away of 6.
  const form = creatorPage
    .locator("form")
    .filter({ has: creatorPage.getByRole("button", { name: "Enregistrer les compétitions" }) });
  await expect(form.getByText("Compétitions de la saison")).toBeVisible();
  await form.getByRole("searchbox", { name: "Rechercher une compétition" }).fill(season.name);
  await form.getByRole("checkbox", { name: new RegExp(`^${season.name} 10( |$)`) }).uncheck();
  await form.getByRole("button", { name: "Enregistrer les compétitions" }).click();
  await expect(form.getByText("Compétitions enregistrées.")).toBeVisible();
  await expect(form.getByText("La ligue est passée en aller simple")).toBeVisible();
  await expect(
    form.getByText("Il faut 10 compétitions pour que 6 joueurs s'affrontent deux fois."),
  ).toBeVisible();
  await expect(format.getByText("Aller simple")).toBeVisible();
  await expect(format.getByText("6 joueurs, 9 compétitions")).toBeVisible();

  // Then 4 players over 6 competitions.
  await form.getByRole("radio", { name: "4 joueurs" }).check();
  for (const n of [7, 8, 9]) {
    await form.getByRole("checkbox", { name: new RegExp(`^${season.name} ${n}( |$)`) }).uncheck();
  }
  await form.getByRole("button", { name: "Enregistrer les compétitions" }).click();
  await expect(form.getByText("Compétitions enregistrées.")).toBeVisible();
  await creatorPage.reload();
  await expect(creatorPage.getByText("1 / 4 participants, Privée")).toBeVisible();
  expect(
    sql(`select cardinality(competition_ids) || ',' || player_target
         from manager_leagues where name = '${league}'`),
  ).toBe("6,4");

  // Another member of the league does not see the block.
  const code = sql(`select invite_code from manager_leagues where name = '${league}'`);
  const friend = await (await browser.newContext()).newPage();
  await friend.goto("/connexion?next=/manager");
  await signUp(friend, newPlayer("mgr-edit-friend"));
  await friend.waitForURL(/\/manager$/);
  await friend.goto(`/manager/rejoindre?code=${code}`);
  await friend.getByRole("button", { name: "Rejoindre la ligue" }).click();
  await expect(friend.getByRole("heading", { level: 1 })).toHaveText(league);
  await expect(friend.getByText("2 / 4 participants, Privée")).toBeVisible();
  // The format is shown to every participant.
  await expect(
    friend.getByRole("region", { name: "Format de la saison" }).getByText("Aller-retour"),
  ).toBeVisible();
  await expect(friend.getByText("Compétitions de la saison")).toBeHidden();
  await expect(friend.getByRole("button", { name: "Enregistrer les compétitions" })).toBeHidden();
});
