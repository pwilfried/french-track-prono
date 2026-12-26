import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signIn, signUp } from "./players";

test("the admin suspends a player, who leaves the general ranking, then lifts the suspension", async ({
  page,
  browser,
}) => {
  // A competition of its own and a player with points in it.
  const tag = `${Date.now() % 1000000}`;
  const target = `Cible E2E ${tag}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('e2e-mod-${tag}', 'Test modération ${tag}', current_date + 340, current_date + 341)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, 'e2e-mod-${tag}-100m', '100 m', 'F', now() + interval '340 days', now() + interval '340 days'
    from c`);
  sql(`with u as (
      insert into auth.users (id, email) values (gen_random_uuid(), 'e2e-mod-${tag}@example.test')
      returning id
    ), p as (
      insert into profiles (id, pseudo, age_confirmed_at) select id, '${target}', now() from u
      returning id
    )
    insert into score_events (user_id, competition_id, event_id, source, points, reason)
    select p.id, e.competition_id, e.id, 'prediction', 12, 'prediction'
    from p, events e where e.slug = 'e2e-mod-${tag}-100m'`);

  const admin = newPlayer("mod");
  await page.goto("/connexion?next=/classement");
  await signUp(page, admin);
  await page.waitForURL(/\/classement$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);
  // Another player watches the general ranking (an admin still sees every line).
  const viewer = newPlayer("viewer");
  const viewerPage = await (await browser.newContext()).newPage();
  // « Général » of the target's competition: its only player is the target (#551 cuts long ones).
  await viewerPage.goto(
    `/connexion?next=${encodeURIComponent(`/classement?vue=general&competition=e2e-mod-${tag}`)}`,
  );
  await signUp(viewerPage, viewer);
  await viewerPage.waitForURL(/\/classement\?vue=general/);
  // The target is first of their competition: on the podium (#1131).
  const ranking = viewerPage.getByRole("list", { name: "Podium" });
  await expect(ranking.getByText(target)).toBeVisible();

  await page.goto("/admin/joueurs");
  await page.getByLabel("Chercher un joueur").fill(`cible e2e ${tag}`);
  const list = page.getByRole("list", { name: "Joueurs" });
  const row = list.getByRole("listitem").filter({ hasText: target });
  await expect(row).toContainText("12 pts");
  // The sheet: rank, predictions, leagues and reports, never the e-mail.
  await row.getByRole("button", { name: `Ouvrir ${target}` }).click();
  const sheet = page.getByRole("complementary", { name: target });
  await expect(sheet).toContainText("Aucune ligue.");
  await expect(sheet).toContainText("Signalements");
  await expect(sheet).not.toContainText("@example.test");
  await sheet.getByRole("button", { name: "Suspendre" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Joueur suspendu." })).toBeVisible();
  await expect(row.getByText("Suspendu", { exact: true })).toBeVisible();

  await viewerPage.reload();
  await expect(viewerPage.getByText(`Tous les joueurs, Test modération ${tag}`)).toBeVisible();
  await expect(viewerPage.getByText(target)).toHaveCount(0);

  await sheet.getByRole("button", { name: "Lever la suspension" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Suspension levée." })).toBeVisible();
  await expect(row.getByText("Suspendu", { exact: true })).toHaveCount(0);
  await viewerPage.reload();
  await expect(ranking.getByText(target)).toBeVisible();

  expect(
    sql(`select count(*) from admin_actions where action = 'moderate_player'
              and payload->>'pseudo' = '${target}'`),
  ).toBe("2");
  sql(`delete from auth.users where email = 'e2e-mod-${tag}@example.test'`);
  sql(`delete from competitions where slug = 'e2e-mod-${tag}'`);
});

test("the admin renames an offensive pseudo and the player is told on the home page", async ({
  page,
  browser,
}) => {
  const admin = newPlayer("ren");
  await page.goto("/connexion?next=/admin/joueurs");
  await signUp(page, admin);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);
  const target = newPlayer("rude");
  const targetPage = await (await browser.newContext()).newPage();
  await targetPage.goto("/connexion?next=/");
  await signUp(targetPage, target);
  const clean = `Propre ${Date.now().toString(36)}`;

  await page.goto("/admin/joueurs");
  await page.getByLabel("Chercher un joueur").fill(target.pseudo);
  const list = page.getByRole("list", { name: "Joueurs" });
  const row = list.getByRole("listitem").filter({ hasText: target.pseudo });
  await row.getByRole("button", { name: `Ouvrir ${target.pseudo}` }).click();
  const sheet = page.getByRole("complementary", { name: target.pseudo });
  // A pseudo is offered; the admin types another one, then confirms.
  await expect(sheet.getByLabel("Nouveau pseudo")).toHaveValue(/^Joueur\d{4}$/);
  await sheet.getByLabel("Nouveau pseudo").fill(clean);
  await sheet.getByRole("button", { name: "Renommer…" }).click();
  await page
    .getByRole("dialog", { name: `Renommer ${target.pseudo} en ${clean} ?` })
    .getByRole("button", { name: "Renommer" })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Pseudo changé." })).toBeVisible();

  await targetPage.goto("/");
  await expect(targetPage.getByText(`tu t'appelles maintenant « ${clean} »`)).toBeVisible();
  expect(
    sql(`select payload->>'renamed_to' from admin_actions
         where action = 'moderate_player' and payload->>'pseudo' = '${target.pseudo}'`),
  ).toBe(clean);
});

test("the admin finds a player by their whole e-mail address, and the search is logged without it", async ({
  page,
}) => {
  const admin = newPlayer("mail");
  await page.goto("/connexion?next=/classement");
  await signUp(page, admin);
  await page.waitForURL(/\/classement$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);
  const tag = Date.now().toString(36);
  const target = `Perdu ${tag}`;
  const email = `perdu-${tag}@example.test`;
  sql(`with u as (
      insert into auth.users (id, email) values (gen_random_uuid(), '${email}') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at) select id, '${target}', now() from u`);

  await page.goto("/admin/joueurs");
  const field = page.getByLabel("Chercher un joueur");
  const search = page.getByRole("button", { name: "Chercher cet e-mail" });
  const list = page.getByRole("list", { name: "Joueurs" });
  // Part of the address finds nobody, on purpose.
  await field.fill(email.slice(0, -1));
  await expect(page.getByText("Recherche par e-mail exact")).toBeVisible();
  await search.click();
  await expect(page.getByText("Aucun compte avec cette adresse exacte.")).toBeVisible();
  // The whole address finds the player, whatever its case; the page never shows it.
  await field.fill(email.toUpperCase());
  await search.click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByRole("listitem")).toContainText(target);
  await expect(page.locator("main")).not.toContainText(/@example\.test/i);
  expect(page.url()).not.toContain("perdu");

  const logged = (condition: string) =>
    sql(`select count(*) from admin_actions a join profiles p on p.id = a.admin_id
         where p.pseudo = '${admin.pseudo}' and a.action = 'search_email' and ${condition}`);
  expect(logged("true")).toBe("2");
  expect(logged(`a.payload->>'pseudo' = '${target}'`)).toBe("1");
  expect(logged("a.payload::text like '%@%'")).toBe("0");

  // Back to a pseudo: a filter kept in « Filtres », then the chip « Tous ».
  await field.fill(target);
  await page.getByRole("button", { name: "Filtres", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Filtres" })
    .getByRole("button", { name: /^Inactifs 30 j/ })
    .click();
  await expect(
    page.getByText(`Aucun pseudo ne contient « ${target} » avec ce filtre.`),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Tous/ }).click();
  await expect(list.getByRole("listitem")).toContainText(target);
  sql(`delete from auth.users where email = '${email}'`);
});

test("the admin signs a player whose account is stolen out of every device, and they sign in again", async ({
  page,
  browser,
}) => {
  const admin = newPlayer("out");
  await page.goto("/connexion?next=/admin/joueurs");
  await signUp(page, admin);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);
  const target = newPlayer("stolen");
  const targetPage = await (await browser.newContext()).newPage();
  await targetPage.goto("/connexion?next=/profil/reglages");
  await signUp(targetPage, target);
  await targetPage.waitForURL(/\/profil\/reglages$/);

  await page.goto("/admin/joueurs");
  await page.getByLabel("Chercher un joueur").fill(target.pseudo);
  const row = page
    .getByRole("list", { name: "Joueurs" })
    .getByRole("listitem")
    .filter({ hasText: target.pseudo });
  await row.getByRole("button", { name: `Ouvrir ${target.pseudo}` }).click();
  await page
    .getByRole("complementary", { name: target.pseudo })
    .getByRole("button", { name: "Déconnecter partout…" })
    .click();
  const dialog = page.getByRole("dialog", { name: `Déconnecter ${target.pseudo} partout ?` });
  await expect(dialog).toContainText("une heure au plus");
  await dialog.getByRole("button", { name: "Déconnecter partout" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Joueur déconnecté de tous ses appareils." }),
  ).toBeVisible();

  // The player's next page asks them to sign in; a new link lets them back in.
  await targetPage.goto("/profil/reglages");
  await targetPage.waitForURL(/\/connexion/);
  await signIn(targetPage, target.email);
  await targetPage.waitForURL(/\/profil\/reglages$/);

  await page.goto("/admin/historique?type=security");
  await expect(page.getByText("Joueur déconnecté partout").first()).toBeVisible();
  expect(
    sql(`select count(*) from admin_actions
         where action = 'sign_out_player' and payload->>'pseudo' = '${target.pseudo}'`),
  ).toBe("1");
});
