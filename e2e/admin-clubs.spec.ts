import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { adminMenu, passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin validates a club typed by a player, then renames it", async ({ page }) => {
  const tag = `${Date.now() % 1000000}`;
  const typed = `Foulees Zclub ${tag}`;
  const fixed = `Foulées du Val ${tag}`;
  const admin = newPlayer("clubs");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);
  sql(`insert into clubs (name, city, source) values ('${typed}', 'Nulle-Part', 'player')`);

  await page.goto("/admin/clubs");
  // The menu counts the clubs waiting for the admin.
  await adminMenu(page).locator("summary").click();
  // The clubs are a tab of « Joueurs »: the entry keeps its name, the counter is its description (#950, #2308).
  const players = adminMenu(page).getByRole("link", { name: "Joueurs", exact: true });
  await expect(players).toHaveAccessibleDescription(/\d+ à traiter$/);
  await adminMenu(page).locator("summary").click();

  // The search finds a club from its words in any order, not only its exact name (#412).
  const search = page.getByLabel("Nom ou ville");
  await search.fill(`${tag} zclub FOULÉES`);
  const list = page.getByRole("list", { name: "Clubs" });
  const row = list.getByRole("listitem").filter({ hasText: typed });
  await expect(row).toContainText("À valider");
  // Grouped action: select, then validate.
  await row.getByRole("checkbox", { name: `Sélectionner ${typed}` }).check();
  await page.getByRole("button", { name: "Valider", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Club validé." })).toBeVisible();
  // Validated, it leaves the clubs to validate; the « Validés » chip shows it.
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: /^Validés\s*\d+/ }).click();
  await list.getByRole("button", { name: `Ouvrir ${typed}` }).click();

  // The detail panel: Entrée saves the new name.
  const panel = page.getByRole("complementary", { name: typed });
  await panel.getByLabel("Nom").fill(fixed);
  await panel.getByLabel("Nom").press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Club enregistré." })).toBeVisible();
  expect(sql(`select validated from clubs where name = '${fixed}'`)).toBe("t");
  sql(`delete from clubs where name = '${fixed}'`);
});

test("the admin merges a typed club into the imported one and its player is told", async ({
  page,
  browser,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const typed = `AC Zmerge${tag}`;
  const real = `Athletic Club de Zmerge${tag}`;
  const player = newPlayer("merged");
  const admin = newPlayer("merger");
  sql(`insert into clubs (name, city, department, source, validated)
       values ('${real}', 'Zmerge${tag}', '92', 'import', true)`);

  // A player signs up with a club typed by hand.
  const playerPage = await (await browser.newContext()).newPage();
  await playerPage.goto("/profil");
  await signUp(playerPage, player);
  await playerPage.waitForURL(/\/profil$/);
  sql(`insert into clubs (name, city, department, source, created_by)
       select '${typed}', 'Zmerge${tag}', '92', 'player', id from profiles where pseudo = '${player.pseudo}'`);
  sql(`update profiles set club_id = (select id from clubs where name = '${typed}')
       where pseudo = '${player.pseudo}'`);

  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);
  await page.goto("/admin/clubs");
  await page.getByLabel("Nom ou ville").fill(`Zmerge${tag}`);
  const row = page
    .getByRole("list", { name: "Clubs" })
    .getByRole("listitem")
    .filter({ hasText: typed });
  // The duplicate is pointed out.
  await expect(row).toContainText(`Ressemble à ${real}`);
  await row.getByRole("button", { name: `Ouvrir ${typed}` }).click();
  await page.getByRole("button", { name: `Fusionner dans ${real}` }).click();
  // A real confirmation window.
  const dialog = page.getByRole("dialog", { name: `Fusionner « ${typed} » dans « ${real} » ?` });
  await dialog.getByRole("button", { name: "Fusionner" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: `Fusionné dans ${real} : 1 joueur déplacé.` }),
  ).toBeVisible();

  expect(sql(`select count(*) from clubs where name = '${typed}'`)).toBe("0");
  expect(
    sql(
      `select c.name from profiles p join clubs c on c.id = p.club_id where p.pseudo = '${player.pseudo}'`,
    ),
  ).toBe(real);
  // The player learns it at the next visit.
  await playerPage.goto("/");
  await expect(playerPage.getByText(`Ton club « ${typed} » existait déjà`)).toBeVisible();
  sql(`delete from clubs where name = '${real}'`);
});

test("the club file undoes a merge, lists past merges, edits and merges the club", async ({
  page,
  browser,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const typed = `AC Zfile${tag}`;
  const real = `Athletic Club de Zfile${tag}`;
  const renamed = `Athletic Zfile Club ${tag}`;
  const other = `Stade Zother${tag}`;
  const player = newPlayer("filed");
  const admin = newPlayer("filer");
  sql(`insert into clubs (name, city, department, source, validated)
       values ('${real}', 'Zfile${tag}', '92', 'import', true),
              ('${other}', 'Zother${tag}', '75', 'import', true)`);

  const playerPage = await (await browser.newContext()).newPage();
  await playerPage.goto("/profil");
  await signUp(playerPage, player);
  await playerPage.waitForURL(/\/profil$/);
  sql(`insert into clubs (name, city, department, source, created_by)
       select '${typed}', 'Zfile${tag}', '92', 'player', id from profiles where pseudo = '${player.pseudo}'`);
  sql(`update profiles set club_id = (select id from clubs where name = '${typed}')
       where pseudo = '${player.pseudo}'`);

  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);
  const realId = sql(`select id from clubs where name = '${real}'`);
  await page.goto(`/admin/clubs/${realId}`);

  // A club to validate looks like this one: merge it here, then change one's mind.
  const card = page.getByRole("region", { name: "Club ressemblant" });
  await card.getByRole("button", { name: "Fusionner ici" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Fusionné" })).toBeVisible();
  expect(sql(`select count(*) from clubs where name = '${typed}'`)).toBe("0");
  await card.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Annulé" })).toBeVisible();
  expect(sql(`select count(*) from clubs where name = '${typed}'`)).toBe("1");
  expect(
    sql(
      `select c.name from profiles p join clubs c on c.id = p.club_id where p.pseudo = '${player.pseudo}'`,
    ),
  ).toBe(typed);
  // The undo is a line of the Historique.
  expect(
    sql(`select count(*) from admin_actions where payload->>'action' = 'undo_merge'
         and payload->>'name' = '${typed}'`),
  ).toBe("1");

  // Merged for good, the merge appears under « Fusions ».
  await card.getByRole("button", { name: "Fusionner ici" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Fusionné" })).toBeVisible();
  await page.reload();
  const merges = page.getByRole("region", { name: "Fusions" });
  await expect(merges).toContainText(typed);
  await expect(merges).toContainText("1 joueur repris");

  // « Modifier » renames the club in place.
  await page.getByRole("button", { name: "Modifier", exact: true }).click();
  await page.getByLabel("Nom", { exact: true }).fill(renamed);
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("status").filter({ hasText: "C'est fait." })).toBeVisible();
  expect(sql(`select count(*) from clubs where name = '${renamed}'`)).toBe("1");

  // « Fusionner dans… » merges it into another club and opens that club's file.
  await page.getByRole("button", { name: "Fusionner dans…" }).click();
  await page.getByLabel("Club où fusionner").fill(`Zother${tag}`);
  await page.getByRole("button", { name: new RegExp(other) }).click();
  await page.getByRole("button", { name: "Fusionner", exact: true }).click();
  await page.waitForURL(
    new RegExp(`/admin/clubs/${sql(`select id from clubs where name = '${other}'`)}$`),
  );
  expect(sql(`select count(*) from clubs where name = '${renamed}'`)).toBe("0");

  sql(`delete from clubs where name = '${other}'`);
});
