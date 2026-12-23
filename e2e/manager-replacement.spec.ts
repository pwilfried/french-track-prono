import { expect } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { chooseSeason, createLeague, test } from "./manager-season";
import { newPlayer, signUp } from "./players";

test("a player of a Manager league gets replaced once the mercato is open: the invitee takes the team", async ({
  browser,
  season,
}) => {
  // Three sign-ups, a join, an invitation and its answer (#1984).
  test.slow();
  const tag = `${Date.now() % 1000000}`;
  const name = `Relayeurs ${tag}`;
  const creator = newPlayer("mgr-rep-owner");
  const leaver = newPlayer("mgr-rep-out");
  const invitee = newPlayer("mgr-rep-in");
  const creatorPage = await (await browser.newContext()).newPage();
  const leaverPage = await (await browser.newContext()).newPage();
  const inviteePage = await (await browser.newContext()).newPage();

  await creatorPage.goto("/manager/creer");
  await signUp(creatorPage, creator);
  await creatorPage.waitForURL(/\/manager\/creer$/);
  await creatorPage.getByLabel("Nom de la ligue").fill(name);
  await chooseSeason(creatorPage, season);
  await createLeague(creatorPage);
  await expect(creatorPage.getByRole("heading", { level: 1 })).toHaveText(name);
  const code = sql(`select invite_code from manager_leagues where name = '${name}'`);

  await leaverPage.goto(`/manager/rejoindre?code=${code}`);
  await signUp(leaverPage, leaver);
  await leaverPage.waitForURL(/\/manager\/rejoindre/);
  await leaverPage.getByRole("button", { name: "Rejoindre la ligue" }).click();
  await expect(leaverPage.getByRole("heading", { level: 1 })).toHaveText(name);
  const leagueUrl = leaverPage.url();

  await inviteePage.goto("/manager/creer");
  await signUp(inviteePage, invitee);
  await inviteePage.waitForURL(/\/manager\/creer$/);

  // Once the mercato is open, « Me faire remplacer » takes the place of « Quitter ».
  sql(`update manager_leagues set mercato_opened_at = now() where name = '${name}'`);
  await leaverPage.reload();
  await expect(leaverPage.getByRole("button", { name: "Quitter la ligue" })).toHaveCount(0);
  await leaverPage.getByRole("link", { name: "Me faire remplacer" }).click();
  await expect(leaverPage.getByRole("heading", { level: 1 })).toHaveText("Me faire remplacer");

  // Look the invitee up by pseudo, choose them, check, send.
  await leaverPage.getByLabel("Son pseudo").fill(invitee.pseudo);
  await leaverPage.getByRole("button", { name: "Chercher" }).click();
  const results = leaverPage.getByRole("list", { name: "Joueurs trouvés" });
  await results.getByRole("link", { name: `Choisir ${invitee.pseudo}` }).click();
  await expect(leaverPage.getByRole("heading", { level: 1 })).toHaveText(
    `Passer le témoin à ${invitee.pseudo} ?`,
  );
  await expect(leaverPage.getByText("Il a 48 heures pour accepter.")).toBeVisible();
  await leaverPage.getByRole("button", { name: "Envoyer l'invitation" }).click();
  await expect(leaverPage.getByRole("heading", { level: 1 })).toHaveText("Remplacement demandé");
  await expect(leaverPage.getByRole("button", { name: "Annuler l'invitation" })).toBeVisible();
  // Nothing changes until the invitee accepts.
  await leaverPage.goto(leagueUrl);
  await expect(leaverPage.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(
    leaverPage
      .getByRole("region", { name: "Remplacement demandé" })
      .getByText(`${invitee.pseudo} a encore`),
  ).toBeVisible();

  // The creator replaces an inactive player from their name.
  await creatorPage.reload();
  await expect(
    creatorPage.getByRole("link", { name: `Faire remplacer ${leaver.pseudo}` }),
  ).toBeVisible();

  // The invitee sees the invitation on the Manager home, reads the numbers, takes the team.
  // Without a league yet, the Manager presentation opens first (#616).
  await inviteePage.goto("/manager");
  await inviteePage
    .getByRole("dialog", { name: "Comment ça marche" })
    .getByRole("button", { name: "Passer la présentation" })
    .click();
  await inviteePage.getByRole("link", { name: "Voir l'invitation" }).click();
  await expect(inviteePage.getByRole("heading", { level: 1 })).toHaveText(
    `${leaver.pseudo} te passe le témoin`,
  );
  await expect(inviteePage.getByText("Tu verras ses athlètes et son alignement")).toBeVisible();
  await inviteePage.getByRole("button", { name: "Prendre l'équipe" }).click();
  await inviteePage.waitForURL(/\/manager\/[^/]+\?reprise=1$/);
  await expect(inviteePage.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(
    inviteePage.getByRole("status").filter({ hasText: "L'équipe est à toi" }),
  ).toBeVisible();
  await expect(inviteePage.getByText(`a repris l'équipe de ${leaver.pseudo} le`)).toBeVisible();

  expect(
    sql(`select string_agg(p.pseudo, ',' order by p.pseudo) from manager_members m
         join manager_leagues l on l.id = m.league_id join profiles p on p.id = m.user_id
         where l.name = '${name}'`),
  ).toBe([creator.pseudo, invitee.pseudo].sort().join(","));

  // The player gone no longer reads the league.
  await leaverPage.goto(leagueUrl);
  await expect(leaverPage.getByRole("heading", { level: 1, name, exact: true })).toHaveCount(0);
});
