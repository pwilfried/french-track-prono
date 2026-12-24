import { expect } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { chooseSeason, createLeague, test } from "./manager-season";
import { newPlayer, signUp } from "./players";

/**
 * #2212: the creator of a private Manager league picks its 5 jokers (a selection proposed), a
 * player sees them before joining, and the creator changes them until the mercato opens.
 */
test("the creator of a Manager league picks its 5 jokers, shown before joining", async ({
  browser,
  season,
}) => {
  test.slow();
  const name = `Jokers ${Date.now() % 1000000}`;
  const creator = newPlayer("mgr-jokers");
  const joiner = newPlayer("mgr-jokers-in");
  const creatorPage = await (await browser.newContext()).newPage();
  const joinerPage = await (await browser.newContext()).newPage();

  await creatorPage.goto("/manager/creer");
  await signUp(creatorPage, creator);
  await creatorPage.waitForURL(/\/manager\/creer$/);
  await creatorPage.getByLabel("Nom de la ligue").fill(name);
  await chooseSeason(creatorPage, season);
  const jokers = creatorPage.getByRole("region", { name: "Les jokers de la ligue" });
  await expect(jokers.getByText("5 cartes sur 5")).toBeVisible();
  // One card taken back: the button asks for one more; Scout fills the hand again.
  await jokers.getByRole("checkbox", { name: /Transfert express/ }).click();
  await expect(creatorPage.getByRole("button", { name: "Choisis encore 1 carte" })).toBeDisabled();
  await jokers.getByRole("checkbox", { name: /Scout/ }).click();
  await createLeague(creatorPage);
  await expect(creatorPage.getByRole("heading", { level: 1 })).toHaveText(name);
  const leagueUrl = creatorPage.url();
  const inviteCode = sql(`select invite_code from manager_leagues where name = '${name}'`);

  // Before joining, the invite link shows the 5 cards of the league.
  await joinerPage.goto("/connexion?next=/manager");
  await signUp(joinerPage, joiner);
  await joinerPage.waitForURL(/\/manager$/);
  await joinerPage.goto(`/manager/rejoindre?code=${inviteCode}`);
  const shown = joinerPage.getByRole("region", { name: "Ses 5 jokers" });
  await expect(shown).toContainText("Scout");
  await expect(shown).toContainText("Capitaine");
  await expect(shown).not.toContainText("Transfert express");

  // The creator changes them while the mercato is not open.
  await creatorPage.getByRole("link", { name: "Changer les jokers" }).click();
  await creatorPage.waitForURL(/\/jokers$/);
  const edit = creatorPage.getByRole("region", { name: "Les jokers de la ligue" });
  await edit.getByRole("checkbox", { name: /Scout/ }).click();
  await edit.getByRole("checkbox", { name: /Faux départ/ }).click();
  await creatorPage.getByRole("button", { name: "Enregistrer" }).click();
  await creatorPage.waitForURL(leagueUrl);
  await joinerPage.reload();
  await expect(shown).toContainText("Faux départ");
  await expect(shown).not.toContainText("Scout");
});
