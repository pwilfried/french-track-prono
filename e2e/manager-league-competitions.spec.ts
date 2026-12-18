import { expect } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { chooseSeason, createLeague, test } from "./manager-season";
import { newPlayer, signUp } from "./players";

test("the creator removes 4 of the 10 competitions before the mercato and the target drops to 4 players", async ({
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
  await chooseSeason(creatorPage, season, 10);
  await createLeague(creatorPage);
  await expect(creatorPage.getByRole("heading", { level: 1 })).toHaveText(league);
  await expect(creatorPage.getByText("1 / 6 participants, Privée")).toBeVisible();

  // The creator takes 4 competitions off, then saves.
  const form = creatorPage
    .locator("form")
    .filter({ has: creatorPage.getByRole("button", { name: "Enregistrer les compétitions" }) });
  await expect(form.getByText("Compétitions de la saison")).toBeVisible();
  await form.getByRole("searchbox", { name: "Rechercher une compétition" }).fill(season.name);
  for (const n of [7, 8, 9, 10]) {
    await form.getByRole("checkbox", { name: new RegExp(`^${season.name} ${n}( |$)`) }).uncheck();
  }
  await form.getByRole("button", { name: "Enregistrer les compétitions" }).click();
  await expect(creatorPage.getByText("Compétitions enregistrées.")).toBeVisible();

  // The target follows: 6 competitions, 4 players.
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
  await expect(friend.getByText("Compétitions de la saison")).toBeHidden();
  await expect(friend.getByRole("button", { name: "Enregistrer les compétitions" })).toBeHidden();
});
