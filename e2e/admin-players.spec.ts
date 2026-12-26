import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signIn, signUp } from "./players";

/** Finds a player by pseudo in the back-office list, then opens their file on one of its tabs. */
async function openFile(page: Page, pseudo: string, tab: "Support" | "Modération") {
  await page.goto("/admin/joueurs");
  await page.getByLabel("Chercher un joueur").fill(pseudo);
  await page
    .getByRole("list", { name: "Joueurs" })
    .getByRole("link", { name: `Ouvrir ${pseudo}` })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: pseudo })).toBeVisible();
  await page.getByRole("tab", { name: new RegExp(`^${tab}`) }).click();
  await expect(page.getByRole("tabpanel", { name: new RegExp(`^${tab}`) })).toBeVisible();
}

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
  await row.getByRole("link", { name: `Ouvrir ${target}` }).click();
  // The file: figures, leagues, latest predictions, never the e-mail.
  await expect(page.getByRole("heading", { level: 1, name: target })).toBeVisible();
  const panel = page.getByRole("tabpanel");
  await expect(panel).toContainText("Dans aucune ligue de pronos.");
  await page.getByRole("tab", { name: "Support" }).click();
  await expect(panel).toContainText("de démonstration");
  await expect(page.locator("main")).not.toContainText("@example.test");
  await page.getByRole("tab", { name: "Modération" }).click();
  await expect(panel).toContainText("Aucun signalement en attente, aucune sanction.");

  // Suspended for 7 days in two taps, then undone in one.
  const banner = (text: string) => page.getByRole("status").filter({ hasText: text });
  const sheet = page.getByRole("dialog", { name: `Suspendre ${target}` });
  await panel.getByRole("button", { name: "Suspendre", exact: true }).click();
  await expect(sheet).toContainText("Motif : Propos insultants.");
  await sheet.getByRole("button", { name: "Suspendre 7 jours" }).click();
  await expect(banner("Suspendu 7 jours.")).toBeVisible();
  await expect(page.getByText(/^Suspendu jusqu'au /)).toBeVisible();
  await panel.getByRole("button", { name: "Annuler" }).click();
  await expect(banner("Action annulée.")).toBeVisible();
  await expect(panel).toContainText("Aucun signalement en attente, aucune sanction.");

  // For good, with a reason of one's own: out of the ranking.
  await panel.getByRole("button", { name: "Suspendre", exact: true }).click();
  await sheet.getByText("Définitif", { exact: true }).click();
  await sheet.getByLabel("Motif", { exact: true }).fill("Nom de ligue déplacé");
  await expect(sheet).toContainText("sans date de fin. Motif : Nom de ligue déplacé.");
  await sheet.getByRole("button", { name: "Suspendre", exact: true }).click();
  await expect(banner("Suspendu sans date de fin.")).toBeVisible();
  await expect(panel.getByRole("list", { name: "Signalements et sanctions" })).toContainText(
    "motif : Nom de ligue déplacé",
  );
  await viewerPage.reload();
  await expect(viewerPage.getByText(`Tous les joueurs, Test modération ${tag}`)).toBeVisible();
  await expect(viewerPage.getByText(target)).toHaveCount(0);

  // « Joueurs » finds the search again; the line says it.
  await page.getByRole("link", { name: "‹ Joueurs" }).click();
  await expect(page.getByLabel("Chercher un joueur")).toHaveValue(`cible e2e ${tag}`);
  await expect(row.getByText("Suspendu", { exact: true })).toBeVisible();

  await row.getByRole("link", { name: `Ouvrir ${target}` }).click();
  await page.getByRole("tab", { name: "Modération" }).click();
  await panel.getByRole("button", { name: "Lever la suspension" }).click();
  await expect(banner("Suspension levée.")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Suspendre", exact: true })).toBeVisible();
  await viewerPage.reload();
  await expect(ranking.getByText(target)).toBeVisible();

  // « Exclure d'un classement » comes back to the file.
  await panel.getByRole("link", { name: "Exclure d'un classement" }).click();
  await page.getByRole("link", { name: "‹ Fiche du joueur" }).click();
  await expect(panel.getByRole("button", { name: "Lever" })).toHaveCount(0);

  expect(
    sql(`select count(*) from admin_actions where action = 'moderate_player'
              and payload->>'pseudo' = '${target}'`),
  ).toBe("4");

  // Deleted with a reason: nothing is sent without one, and the list says it is done.
  await panel.getByRole("button", { name: "Supprimer le compte" }).click();
  const removal = page.getByRole("dialog", { name: `Supprimer le compte de ${target}` });
  await expect(removal.getByRole("button", { name: "Supprimer", exact: true })).toBeDisabled();
  await removal.getByRole("button", { name: "Spam" }).click();
  await removal.getByRole("button", { name: "Supprimer", exact: true }).click();
  await expect(banner("Compte supprimé.")).toBeVisible();
  expect(
    sql(`select reason from admin_actions where payload->>'action' = 'delete'
              and payload->>'pseudo' = '${target}'`),
  ).toBe("Spam");
  expect(sql(`select count(*) from profiles where pseudo = '${target}'`)).toBe("0");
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

  await openFile(page, target.pseudo, "Modération");
  await page.getByRole("button", { name: "Renommer" }).click();
  // A pseudo is offered; the admin types another one.
  const sheet = page.getByRole("dialog", { name: `Renommer ${target.pseudo}` });
  await expect(sheet.getByLabel("Nouveau pseudo")).toHaveValue(/^Joueur\d{4}$/);
  await sheet.getByLabel("Nouveau pseudo").fill(clean);
  await sheet.getByRole("button", { name: "Renommer" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Pseudo changé." })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: clean })).toBeVisible();

  await targetPage.goto("/");
  await expect(targetPage.getByText(`tu t'appelles maintenant « ${clean} »`)).toBeVisible();
  expect(
    sql(`select payload->>'renamed_to' from admin_actions
         where action = 'moderate_player' and payload->>'pseudo' = '${target.pseudo}'`),
  ).toBe(clean);
});

test("the admin opens a file while the search is still waiting, and « back » finds the search again", async ({
  page,
}) => {
  const admin = newPlayer("fast");
  await page.goto("/connexion?next=/admin/joueurs");
  await signUp(page, admin);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);
  // The newest player is listed before any search: their line can be tapped while typing.
  const target = `Rapide ${Date.now().toString(36)}`;
  const id = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-${target.replace(" ", "-")}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at) select id, '${target}', now() from u
    returning id`);
  // A slow file: longer to come than the pause in the typing that starts the search.
  await page.route(
    (url) => url.pathname === `/admin/joueurs/${id}`,
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      await route.continue();
    },
  );

  await page.goto("/admin/joueurs");
  const field = page.getByLabel("Chercher un joueur");
  await field.fill(target);
  await page
    .getByRole("list", { name: "Joueurs" })
    .getByRole("link", { name: `Ouvrir ${target}` })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: target })).toBeVisible();
  await page.goBack();
  await expect(field).toHaveValue(target);
  sql(`delete from auth.users where id = '${id}'`);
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

  await openFile(page, target.pseudo, "Support");
  await page
    .getByRole("region", { name: "Compte volé ?" })
    .getByRole("button", { name: "Déconnecter partout" })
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
