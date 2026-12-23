import { expect } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { chooseSeason, createLeague, test } from "./manager-season";
import { newPlayer, signUp } from "./players";

test("a player leaves a Manager league before the mercato, comes back with the code, then can no longer leave", async ({
  browser,
  season,
}) => {
  // Two sign-ups, a join, a departure and a return (#1983).
  test.slow();
  const tag = `${Date.now() % 1000000}`;
  const name = `Partants ${tag}`;
  const creator = newPlayer("mgr-leave-owner");
  const leaver = newPlayer("mgr-leave");
  const creatorPage = await (await browser.newContext()).newPage();
  const leaverPage = await (await browser.newContext()).newPage();

  await creatorPage.goto("/manager/creer");
  await signUp(creatorPage, creator);
  await creatorPage.waitForURL(/\/manager\/creer$/);
  await creatorPage.getByLabel("Nom de la ligue").fill(name);
  await chooseSeason(creatorPage, season);
  await createLeague(creatorPage);
  await expect(creatorPage.getByRole("heading", { level: 1 })).toHaveText(name);
  // The creator does not leave: they delete the league (#1985).
  await expect(creatorPage.getByRole("button", { name: "Quitter la ligue" })).toHaveCount(0);
  const code = sql(`select invite_code from manager_leagues where name = '${name}'`);

  await leaverPage.goto(`/manager/rejoindre?code=${code}`);
  await signUp(leaverPage, leaver);
  await leaverPage.waitForURL(/\/manager\/rejoindre/);
  await leaverPage.getByRole("button", { name: "Rejoindre la ligue" }).click();
  await expect(leaverPage.getByRole("heading", { level: 1 })).toHaveText(name);
  const leagueUrl = leaverPage.url();

  // « Quitter la ligue » asks first: « Rester » keeps the player in.
  await expect(
    leaverPage.getByText("Tu peux partir tant que le mercato n'a pas commencé."),
  ).toBeVisible();
  await leaverPage.getByRole("button", { name: "Quitter la ligue" }).click();
  const sheet = leaverPage.getByRole("dialog", { name: `Quitter ${name} ?` });
  await expect(sheet).toContainText("Ta place se libère pour quelqu'un d'autre");
  await sheet.getByRole("button", { name: "Rester" }).click();
  await expect(sheet).toBeHidden();

  await leaverPage.getByRole("button", { name: "Quitter la ligue" }).click();
  await sheet.getByRole("button", { name: "Quitter la ligue" }).click();
  await leaverPage.waitForURL(/\/manager\?quittee=1$/);
  await expect(
    leaverPage.getByRole("status").filter({ hasText: "Tu as quitté la ligue." }),
  ).toBeVisible();
  expect(
    sql(`select count(*) from manager_members m join manager_leagues l on l.id = m.league_id
         where l.name = '${name}'`),
  ).toBe("1");
  // The player gone no longer reads the league.
  await leaverPage.goto(leagueUrl);
  await expect(leaverPage.getByRole("heading", { level: 1, name, exact: true })).toHaveCount(0);

  // They come back with the code, as a newcomer.
  await leaverPage.goto(`/manager/rejoindre?code=${code}`);
  await leaverPage.getByRole("button", { name: "Rejoindre la ligue" }).click();
  await expect(leaverPage.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(leaverPage.getByText("2 / 4 participants, Privée")).toBeVisible();

  // Once the mercato is open, leaving is no longer offered, and the page says why.
  sql(`update manager_leagues set mercato_opened_at = now() where name = '${name}'`);
  await leaverPage.reload();
  await expect(
    leaverPage.getByText("Le mercato a commencé : tu ne peux plus quitter la ligue"),
  ).toBeVisible();
  await expect(leaverPage.getByRole("button", { name: "Quitter la ligue" })).toHaveCount(0);
});
