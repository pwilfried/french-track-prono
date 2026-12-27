import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { openPlayerFile, passSecondFactor } from "./admin";
import { comingCompetition, deleteCompetition } from "./competitions";
import { countInLeagues, newPlayer, signUp } from "./players";

/**
 * #2388: a player reports a pseudo from the card of a ranking; the admin replaces it, with a
 * warning; the player reads why and chooses another one, never the same.
 */
test("a reported pseudo is replaced by the admin, and the player chooses another one", async ({
  browser,
}) => {
  test.slow();
  const tag = Date.now().toString(36);
  const [reporter, target, admin] = [newPlayer("sig"), newPlayer("rude"), newPlayer("sigadm")];
  const competition = comingCompetition(`e2e-pseudo-${tag}`);
  const newPage = async () => (await browser.newContext()).newPage();
  const [page, targetPage, adminPage] = [await newPage(), await newPage(), await newPage()];
  const idOf = (email: string) => `(select id from auth.users where email = '${email}')`;
  try {
    await page.goto("/connexion?next=/regles");
    await signUp(page, reporter);
    await targetPage.goto("/connexion?next=/regles");
    await signUp(targetPage, target);
    await adminPage.goto("/connexion?next=/regles");
    await signUp(adminPage, admin);
    // Both in a league, with 10 points each in a final locked since they joined.
    const league = sql(`insert into leagues (name, owner_id)
      select 'Signalements ${tag}', ${idOf(reporter.email)} returning id`);
    sql(`insert into league_members (league_id, user_id, role)
      values ('${league}', ${idOf(reporter.email)}, 'owner'),
             ('${league}', ${idOf(target.email)}, 'member')`);
    sql(`insert into league_competitions (league_id, competition_id)
      select '${league}', id from competitions where slug = '${competition}'`);
    sql(`update events set lock_at = now(), starts_at = now() where slug = '${competition}-100m'`);
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
      select u.id, e.competition_id, e.id, 'prediction', 10, 'prediction',
             jsonb_build_object('reasons', '[{"kind":"exact","slot":1}]'::jsonb)
      from auth.users u, events e
      where u.email in ('${reporter.email}', '${target.email}') and e.slug = '${competition}-100m'`);
    countInLeagues(competition);

    // The player's own card offers nothing; the other one does.
    await page.goto(`/ligues/${league}`);
    const ranking = page.getByRole("list", { name: "Classement" });
    await ranking.getByRole("button", { name: `Voir la fiche de ${reporter.pseudo}` }).click();
    await expect(
      ranking.getByRole("region", { name: `Fiche de ${reporter.pseudo}` }),
    ).toBeVisible();
    await expect(ranking.getByRole("button", { name: "Signaler ce pseudo" })).toHaveCount(0);
    await ranking.getByRole("button", { name: `Voir la fiche de ${target.pseudo}` }).click();
    const card = ranking.getByRole("region", { name: `Fiche de ${target.pseudo}` });
    await card.getByRole("button", { name: "Signaler ce pseudo" }).click();
    const sheet = page.getByRole("dialog", { name: "Signaler ce pseudo" });
    await sheet.getByRole("radio", { name: "Insultant ou choquant" }).check();
    await sheet.getByRole("button", { name: "Envoyer le signalement" }).click();
    const sent = page.getByRole("dialog", { name: "Signalement envoyé" });
    await expect(sent.getByRole("status")).toContainText("Merci, c'est envoyé.");
    await sent.getByRole("button", { name: "Fermer" }).click();
    await expect(card).toContainText("Tu as déjà signalé ce pseudo.");
    await page.reload();
    await ranking.getByRole("button", { name: `Voir la fiche de ${target.pseudo}` }).click();
    await expect(card).toContainText("Tu as déjà signalé ce pseudo.");

    // The admin finds it in the file, and replaces the pseudo.
    sql(`update profiles set is_admin = true where id = ${idOf(admin.email)}`);
    await adminPage.goto("/admin/joueurs");
    await passSecondFactor(adminPage);
    await openPlayerFile(adminPage, target.pseudo, "Modération");
    await expect(adminPage.getByRole("tabpanel")).toContainText("Pseudo signalé par 1 joueur");
    await expect(adminPage.getByRole("tabpanel")).not.toContainText(reporter.pseudo);
    await adminPage.getByRole("button", { name: "Renommer et avertir" }).click();
    await adminPage
      .getByRole("dialog", { name: `Renommer ${target.pseudo}` })
      .getByRole("button", { name: "Renommer et avertir" })
      .click();
    await expect(
      adminPage.getByRole("status").filter({ hasText: "Pseudo changé, joueur averti." }),
    ).toBeVisible();
    const heading = adminPage.getByRole("heading", { level: 1, name: /^Joueur_\d{4,6}$/ });
    await expect(heading).toBeVisible();
    const provisional = (await heading.textContent())!;

    // The player reads why, then chooses: the former pseudo is refused, another one is taken.
    await targetPage.goto("/");
    const yellow = targetPage.getByRole("dialog", { name: "Carton jaune" });
    await expect(yellow).toContainText("Pseudo inapproprié");
    await expect(yellow).toContainText(`En attendant, tu t'appelles ${provisional}.`);
    await yellow.getByRole("button", { name: "Choisir un autre pseudo" }).click();
    await targetPage.waitForURL(/\/profil\/modifier$/);
    const field = targetPage.getByRole("textbox", { name: "Pseudo", exact: true });
    const save = targetPage.getByRole("button", { name: "Enregistrer" });
    await field.fill(target.pseudo.toUpperCase());
    await save.click();
    await expect(targetPage.getByText("L'équipe a remplacé ce pseudo")).toBeVisible();
    await field.fill(`Propre ${tag}`);
    await save.click();
    await targetPage.waitForURL(/\/profil\?enregistre=1$/);
    expect(sql(`select pseudo from profiles where id = ${idOf(target.email)}`)).toBe(
      `Propre ${tag}`,
    );
    await targetPage.goto("/");
    await expect(targetPage.getByRole("heading", { level: 1 })).toContainText(`Propre ${tag}`);
    await expect(yellow).toHaveCount(0);
  } finally {
    sql(`delete from leagues where name = 'Signalements ${tag}'`, { idempotent: true });
    for (const { email } of [reporter, target, admin])
      sql(`delete from auth.users where email = '${email}'`, { idempotent: true });
    deleteCompetition(competition);
  }
});
