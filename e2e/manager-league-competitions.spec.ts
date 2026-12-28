import { expect } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { choosePlayers, chooseSeason, createLeague, test } from "./manager-season";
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
  await choosePlayers(creatorPage, 6);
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
  await choosePlayers(form, 4);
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

test("a competition already started is not offered, and leaves a league not launched yet without blocking its creator", async ({
  page,
  season,
}) => {
  test.slow();
  const league = `Partis ${Date.now() % 1000000}`;
  // Nothing moves the status of a competition once it starts: it stays « upcoming » (#2818).
  const start = (n: number) =>
    sql(`update competitions set starts_on = current_date - 2, ends_on = current_date + 1
         where id = '${season.ids[n - 1]}'`);
  const row = (n: number) =>
    page.getByRole("checkbox", { name: new RegExp(`^${season.name} ${n}( |$)`) });
  const search = page.getByRole("searchbox", { name: "Rechercher une compétition" });
  start(10);

  await page.goto("/manager/creer");
  await signUp(page, newPlayer("mgr-started"));
  await page.waitForURL(/\/manager\/creer$/);
  await search.fill(season.name);
  await expect(row(9)).toBeVisible();
  await expect(row(10)).toHaveCount(0);
  await search.fill("");
  await page.getByLabel("Nom de la ligue").fill(league);
  await choosePlayers(page, 4);
  await chooseSeason(page, season, 5);
  await createLeague(page);

  // The first of the five starts before the mercato: the creator is told, and saves the others.
  start(1);
  await page.reload();
  const form = page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Enregistrer les compétitions" }) });
  const notice = form.getByText(`${season.name} 1 a déjà commencé : elle ne compte plus.`);
  await expect(notice).toBeVisible();
  await expect(form.getByText("4 compétitions, 4 joueurs, aller simple")).toBeVisible();
  await form.getByRole("button", { name: "Enregistrer les compétitions" }).click();
  await expect(form.getByText("Compétitions enregistrées.")).toBeVisible();
  await expect(notice).toBeHidden();
  expect(
    sql(`select cardinality(competition_ids) from manager_leagues where name = '${league}'`),
  ).toBe("4");
});
