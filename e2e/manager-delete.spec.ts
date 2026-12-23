import { expect } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { chooseSeason, createLeague, test } from "./manager-season";
import { newPlayer, signUp } from "./players";

test("the creator deletes a Manager league before the mercato: its participant is told and its code no longer works", async ({
  browser,
  season,
}) => {
  // Two sign-ups, a join and a deletion (#1985).
  test.slow();
  const tag = `${Date.now() % 1000000}`;
  const name = `Effacés ${tag}`;
  const creator = newPlayer("mgr-delete-owner");
  const member = newPlayer("mgr-delete");
  const creatorPage = await (await browser.newContext()).newPage();
  const memberPage = await (await browser.newContext()).newPage();

  await creatorPage.goto("/manager/creer");
  await signUp(creatorPage, creator);
  await creatorPage.waitForURL(/\/manager\/creer$/);
  await creatorPage.getByLabel("Nom de la ligue").fill(name);
  await chooseSeason(creatorPage, season);
  await createLeague(creatorPage);
  await expect(creatorPage.getByRole("heading", { level: 1 })).toHaveText(name);
  const code = sql(`select invite_code from manager_leagues where name = '${name}'`);

  await memberPage.goto(`/manager/rejoindre?code=${code}`);
  await signUp(memberPage, member);
  await memberPage.waitForURL(/\/manager\/rejoindre/);
  await memberPage.getByRole("button", { name: "Rejoindre la ligue" }).click();
  await expect(memberPage.getByRole("heading", { level: 1 })).toHaveText(name);
  const leagueUrl = memberPage.url();
  // Only the creator deletes the league.
  await expect(memberPage.getByRole("button", { name: "Supprimer la ligue" })).toHaveCount(0);

  // « Supprimer la ligue » asks first: « Garder la ligue » keeps it.
  await creatorPage.reload();
  const block = creatorPage.getByRole("region", { name: "Supprimer la ligue" });
  await expect(
    block.getByText("Tu peux la supprimer tant que le mercato n'a pas commencé."),
  ).toBeVisible();
  await block.getByRole("button", { name: "Supprimer la ligue" }).click();
  const sheet = creatorPage.getByRole("dialog", { name: `Supprimer ${name} ?` });
  await expect(sheet).toContainText("l'autre participant, qui sera prévenu");
  await expect(sheet).toContainText("C'est définitif.");
  await sheet.getByRole("button", { name: "Garder la ligue" }).click();
  await expect(sheet).toBeHidden();

  await block.getByRole("button", { name: "Supprimer la ligue" }).click();
  await sheet.getByRole("button", { name: "Supprimer la ligue" }).click();
  await creatorPage.waitForURL(/\/manager\?supprimee=1$/);
  await expect(
    creatorPage.getByRole("status").filter({ hasText: "La ligue est supprimée." }),
  ).toBeVisible();
  expect(sql(`select count(*) from manager_leagues where name = '${name}'`)).toBe("0");

  // The participant is told once, on the home page, and no longer reads the league.
  await memberPage.goto("/");
  const notice = memberPage
    .getByRole("status")
    .filter({ hasText: `La ligue Manager « ${name} » a été supprimée` });
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "OK" }).click();
  await expect(notice).toHaveCount(0);
  await memberPage.goto(leagueUrl);
  await expect(memberPage.getByRole("heading", { level: 1, name, exact: true })).toHaveCount(0);

  // Its code no longer works.
  await memberPage.goto(`/manager/rejoindre?code=${code}`);
  await memberPage.getByRole("button", { name: "Rejoindre la ligue" }).click();
  await expect(memberPage.locator("main").getByRole("alert")).toContainText(
    "Ce code ne correspond à aucune ligue.",
  );
});

test("the creator can no longer delete a Manager league once the mercato is open", async ({
  page,
  season,
}) => {
  const name = `Gardés ${Date.now() % 1000000}`;
  await page.goto("/manager/creer");
  await signUp(page, newPlayer("mgr-delete-open"));
  await page.waitForURL(/\/manager\/creer$/);
  await page.getByLabel("Nom de la ligue").fill(name);
  await chooseSeason(page, season);
  await createLeague(page);
  await expect(page.getByRole("button", { name: "Supprimer la ligue" })).toBeVisible();

  sql(`update manager_leagues set mercato_opened_at = now() where name = '${name}'`);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(page.getByRole("button", { name: "Supprimer la ligue" })).toHaveCount(0);
  expect(sql(`select count(*) from manager_leagues where name = '${name}'`)).toBe("1");
});
