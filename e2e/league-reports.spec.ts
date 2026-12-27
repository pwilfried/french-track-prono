import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { comingCompetition, deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

test("a player reports a public league and the admin renames it", async ({ browser }) => {
  const tag = `${Date.now() % 1000000}`;
  const name = `Douteuse ${tag}`;
  const creator = newPlayer("repcreate");
  const reporter = newPlayer("reporter");
  const admin = newPlayer("modo");
  const creatorPage = await (await browser.newContext()).newPage();
  const reporterPage = await (await browser.newContext()).newPage();
  const adminPage = await (await browser.newContext()).newPage();

  const competition = comingCompetition(`e2e-rep-${tag}`);
  await creatorPage.goto(`/ligues/creer?competition=${competition}`);
  await signUp(creatorPage, creator);
  await creatorPage.waitForURL(/\/ligues\/creer/);
  await creatorPage.getByLabel("Nom de la ligue").fill(name);
  await creatorPage.getByRole("switch", { name: /Ligue publique/ }).check();
  await creatorPage.getByRole("button", { name: "Créer la ligue" }).click();
  await expect(creatorPage.getByText("Ligue créée", { exact: true })).toBeVisible();

  // Another player reports it from the list of public leagues.
  await reporterPage.goto("/connexion?next=/ligues");
  await signUp(reporterPage, reporter);
  await reporterPage.waitForURL(/\/ligues$/);
  await reporterPage.getByRole("tab", { name: "Découvrir" }).click();
  // Only the first 10 leagues show: search the new one by its name (#1877).
  await reporterPage.getByRole("searchbox", { name: "Chercher une ligue publique" }).fill(name);
  await reporterPage.getByRole("button", { name: `Signaler la ligue ${name} à l'admin` }).click();
  await expect(reporterPage.locator("main").getByRole("status")).toContainText("Signalée");
  sql(`insert into league_members (league_id, user_id)
       select l.id, p.id from leagues l, profiles p
       where l.name = '${name}' and p.pseudo = '${reporter.pseudo}'`);

  // The admin sees it among the reported leagues and renames it.
  await adminPage.goto("/connexion");
  await signUp(adminPage, admin);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
  );
  await passSecondFactor(adminPage);
  await adminPage.goto("/admin/ligues");
  // Found by its name among the reported leagues; its file shows the members.
  await adminPage.getByLabel("Chercher une ligue").fill(name);
  await adminPage.getByRole("button", { name: /^Signalées/ }).click();
  const row = adminPage
    .getByRole("list", { name: "Ligues" })
    .getByRole("listitem")
    .filter({ hasText: name });
  await expect(row).toContainText("Signalée");
  await row.getByRole("link", { name: `Ouvrir ${name}` }).click();
  await expect(adminPage.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(adminPage.getByRole("link", { name: /Signalements à traiter/ })).toBeVisible();
  const members = adminPage.getByRole("list", { name: "Membres, par points" });
  await expect(members).toContainText(creator.pseudo);
  // The reporter joined this public league: the admin removes them (confirmed, logged).
  await members.getByRole("button", { name: `Retirer ${reporter.pseudo}` }).click();
  await adminPage
    .getByRole("dialog", { name: `Retirer ${reporter.pseudo} de la ligue ?` })
    .getByRole("button", { name: "Retirer" })
    .click();
  await expect(adminPage.getByRole("status").filter({ hasText: "Membre retiré." })).toBeVisible();
  await expect(members).not.toContainText(reporter.pseudo);
  // Entrée renames it; its reports are cleared, and « Ligues » finds the search again.
  const actions = adminPage.getByRole("region", { name: "Actions" });
  await actions.getByRole("button", { name: "Renommer" }).click();
  await actions.getByLabel("Nouveau nom").fill(`Gazelles ${tag}`);
  await actions.getByLabel("Nouveau nom").press("Enter");
  await expect(adminPage.getByRole("status").filter({ hasText: "Ligue renommée." })).toBeVisible();
  await expect(adminPage.getByRole("heading", { level: 1, name: `Gazelles ${tag}` })).toBeVisible();
  await adminPage.getByRole("link", { name: "‹ Ligues" }).click();
  await expect(adminPage.getByLabel("Chercher une ligue")).toHaveValue(name);
  await expect(row).toHaveCount(0);
  await adminPage.goto("/admin/historique");
  await expect(
    adminPage.getByRole("list", { name: "Actions" }).getByRole("listitem").first(),
  ).toContainText("Ligue modérée");

  deleteCompetition(competition);
});
