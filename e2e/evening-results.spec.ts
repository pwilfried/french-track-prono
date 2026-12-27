import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

const tag = `${Date.now() % 1000000}`;
const competition = `e2e-evening-${tag}`;

// Cleanup runs even when the test fails midway, so no athlete is left behind.
test.afterEach(() => {
  sql(`delete from competitions where slug = '${competition}'`);
  sql(`delete from athletes where slug like 'e2e-evening-_-${tag}'`);
});

/** Pasting the results of a whole evening: read, settle a close name, send, correct (#2300). */
test("an admin pastes an evening, picks a close name, sends the podium and corrects it", async ({
  page,
}) => {
  const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const event = sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${competition}', 'Soirée E2E ${tag}', '${day}', '${day}')
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
    select id, '${competition}-100m', '100 m', 'M', now() - interval '3 hours',
           now() - interval '3 hours', 'final'
    from c returning id`);
  const names = ["Alex Exemple", "Ben Teste", "Carl Essaye", "Dan Reste"];
  names.forEach((name, n) =>
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('e2e-evening-${n}-${tag}', '${name} ${tag}', 'FRA', 'M')`),
  );
  sql(`insert into entries (event_id, athlete_id)
       select '${event}', id from athletes where slug like 'e2e-evening-_-${tag}'`);

  const player = newPlayer("evening");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);

  const document = (third: string, second = `Ben Teste ${tag}`) => `Men's 100m Final
1 Alex Exemple ${tag} FRA 9.85
2 ${second} FRA 9.90
3 ${third} FRA 9.95
Men's 100m Heats
1 Zed Autre FRA 10.20`;

  await page.goto(`/admin/competitions/${competition}/resultats`);
  await page.getByLabel("Ou colle les résultats").fill(document(`Carl Essai ${tag}`));
  await page.getByRole("button", { name: "Lire la soirée" }).click();

  // The heats are left apart; the near name is proposed, never taken.
  await expect(page.getByText(/1 bloc laissé de côté/)).toBeVisible();
  const card = page.getByRole("listitem").filter({ hasText: "100m" });
  await expect(card.getByText("À régler")).toBeVisible();
  await expect(page.getByRole("button", { name: "Rien à envoyer pour l'instant" })).toBeDisabled();
  await card
    .getByLabel(new RegExp(`Carl Essai ${tag}`))
    .selectOption({ label: `Carl Essaye ${tag}` });
  await expect(card.getByText("Prêt")).toBeVisible();

  // The sheet of the event: every line, then closed.
  await card.getByRole("button", { name: "Voir la feuille" }).click();
  const sheet = page.getByRole("dialog", { name: /Feuille/ });
  await expect(sheet).toContainText(`Carl Essaye ${tag}`);
  await expect(sheet.getByRole("button", { name: "Précédente" })).toBeDisabled();
  await expect(sheet.getByRole("button", { name: "Suivante" })).toBeDisabled();
  await sheet.getByRole("button", { name: "Fermer" }).click();
  await expect(sheet).toBeHidden();

  await page.getByRole("button", { name: "Envoyer le podium" }).click();
  await expect(card.getByText("Envoyé", { exact: true })).toBeVisible();
  await expect
    .poll(() => sql(`select count(*) from results where event_id = '${event}'`))
    .toBe("3");

  // The same document again: nothing to do. A changed podium shows before and after, and is
  // replaced only with « Corriger ».
  await page.goto(`/admin/competitions/${competition}/resultats`);
  await page.getByLabel("Ou colle les résultats").fill(document(`Carl Essaye ${tag}`));
  await page.getByRole("button", { name: "Lire la soirée" }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "100m" }).getByText("Identique : ignoré"),
  ).toBeVisible();

  await page
    .getByLabel("Ou colle les résultats")
    .fill(document(`Carl Essaye ${tag}`, `Dan Reste ${tag}`));
  await page.getByRole("button", { name: "Lire la soirée" }).click();
  const changed = page.getByRole("listitem").filter({ hasText: "100m" });
  await expect(changed.getByText("Déjà envoyé", { exact: true })).toBeVisible();
  await expect(changed.getByText("Dans ce document")).toBeVisible();
  await expect(page.getByRole("button", { name: "Rien à envoyer pour l'instant" })).toBeDisabled();
  await changed.getByLabel("Corriger le résultat déjà envoyé").check();
  await changed.getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(changed.getByText("Envoyé", { exact: true })).toBeVisible();

  // #2382: two ranked athletes only are sent once the admin confirms the incomplete podium.
  await page.getByLabel("Ou colle les résultats").fill(`Men's 100m Final
1 Alex Exemple ${tag} FRA 9.85
2 Ben Teste ${tag} FRA 9.90
Carl Essaye ${tag} FRA DNF`);
  await page.getByRole("button", { name: "Lire la soirée" }).click();
  await expect(changed.getByText("Podium incomplet")).toBeVisible();
  await changed.getByLabel("Corriger le résultat déjà envoyé").check();
  await expect(changed.getByRole("button", { name: "Envoyer", exact: true })).toBeHidden();
  await changed.getByLabel(/personne d'autre n'est classé/).check();
  await changed.getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(changed.getByText("Envoyé", { exact: true })).toBeVisible();
  await expect
    .poll(() => sql(`select count(*) from results where event_id = '${event}'`))
    .toBe("2");
});
