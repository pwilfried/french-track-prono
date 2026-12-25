import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { openAdminSection, passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("an admin sets the tolerance and the Chrono margin of a discipline, and undoes it", async ({
  page,
}) => {
  const name = `Règles E2E ${Date.now() % 1000000}`;
  sql(`insert into disciplines (name, family, unit, lower_is_better, tolerance)
       values ('${name}', 'middle', 'time', true, 0.5)`);
  try {
    const player = newPlayer("tolerance");
    await page.goto("/profil");
    await signUp(page, player);
    await page.waitForURL(/\/profil$/);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    await passSecondFactor(page);

    await page.goto("/admin");
    await openAdminSection(page, "Disciplines");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Disciplines");
    // A new discipline starts with the margin of its family.
    const row = page.getByRole("button", { name });
    await expect(row).toContainText("Tolérance ±0,50 s, Chrono ±1,00 s");

    await row.click();
    const sheet = page.getByRole("dialog", { name });
    const tolerance = sheet.getByLabel("Tolérance du prono", { exact: true });
    const margin = sheet.getByLabel("Marge du joker Chrono", { exact: true });
    const save = sheet.getByRole("button", { name: "Enregistrer", exact: true });
    await tolerance.fill("0");
    await save.click();
    await expect(sheet.getByRole("alert").filter({ hasText: "Tolérance invalide" })).toBeVisible();

    await tolerance.fill("0,3");
    await margin.fill("1,5");
    await save.click();
    await expect(
      sheet.getByRole("status").filter({ hasText: `Enregistré pour ${name}` }),
    ).toBeVisible();
    await sheet.getByRole("button", { name: "Annuler" }).click();
    await expect(sheet.getByRole("status").filter({ hasText: "Annulé" })).toBeVisible();
    await expect(tolerance).toHaveValue("0,5");
    await expect(margin).toHaveValue("1");

    await tolerance.fill("0,4");
    await save.click();
    await expect(
      sheet.getByRole("status").filter({ hasText: `Enregistré pour ${name}` }),
    ).toBeVisible();
    await page.reload();
    await expect(row).toContainText("Tolérance ±0,40 s, Chrono ±1,00 s");
  } finally {
    sql(`delete from disciplines where name = '${name}'`);
  }
});

test("an admin takes the suggested bounds of a discipline, then deletes one never used (#2379)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const name = `Bornes E2E ${tag}`;
  const unused = `Inutile E2E ${tag}`;
  const competition = `e2e-bounds-${tag}`;
  // A results sheet of today: ten athletes from 50 to 59 s, the last one out of the bounds.
  sql(`insert into disciplines (name, family, unit, lower_is_better, tolerance, mark_min, mark_max)
         values ('${name}', 'hurdles', 'time', true, 0.05, 45, 58.5),
                ('${unused}', 'hurdles', 'time', true, 0.05, 45, 58.5);
       insert into competitions (slug, name, starts_on, ends_on)
         values ('${competition}', 'Test bornes ${tag}', current_date - 1, current_date + 1);
       insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
         select id, '${competition}', '${name}', 'F', now(), now() from competitions
         where slug = '${competition}';
       insert into athletes (slug, name, country_code, gender)
         select '${competition}-' || n, 'Bornes ' || n, 'FRA', 'F' from generate_series(1, 10) n;
       insert into entries (event_id, athlete_id)
         select e.id, a.id from events e, athletes a
         where e.slug = '${competition}' and a.slug like '${competition}-%';
       insert into event_performances (event_id, athlete_id, status, place, mark)
         select e.id, a.id, 'ok', n, (49 + n) || '.00'
         from events e, generate_series(1, 10) n join athletes a on a.slug = '${competition}-' || n
         where e.slug = '${competition}'`);
  try {
    const player = newPlayer("bounds");
    await page.goto("/profil");
    await signUp(page, player);
    await page.waitForURL(/\/profil$/);
    sql(`update profiles set is_admin = true
         where id = (select id from auth.users where email = '${player.email}')`);
    await passSecondFactor(page);

    await page.goto("/admin/disciplines");
    const row = page.getByRole("listitem").getByRole("button", { name: `${name} Tolérance` });
    await expect(row).toContainText("45,00 s à 58,50 s");
    await expect(row).toContainText("À regarder");

    await row.click();
    const sheet = page.getByRole("dialog", { name });
    await expect(sheet).toContainText("utilisée par 1 épreuve : pas de suppression");
    await expect(sheet).toContainText("Proposé d'après les 10 marques en base");
    await sheet.getByRole("button", { name: "Prendre" }).click();
    await expect(sheet.getByLabel("Borne basse")).toHaveValue("47,50");
    await expect(sheet.getByLabel("Borne haute")).toHaveValue("1:05,00");
    await sheet.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(
      sheet.getByRole("status").filter({ hasText: "Les bornes comptent tout de suite" }),
    ).toBeVisible();
    await page.reload();
    await expect(row).toContainText("47,50 s à 1:05");
    await expect(row).not.toContainText("À regarder");

    await page.getByRole("button", { name: unused }).click();
    const other = page.getByRole("dialog", { name: unused });
    await other.getByRole("button", { name: "Supprimer la discipline" }).click();
    await other.getByRole("button", { name: "Oui, supprimer" }).click();
    await expect(
      other.getByRole("status").filter({ hasText: `${unused} est supprimée` }),
    ).toBeVisible();
    await page.reload();
    await expect(row).toBeVisible();
    await expect(page.getByRole("button", { name: unused })).toHaveCount(0);

    // Both are in the history, the bounds before and after.
    await page.goto("/admin/historique");
    await expect(page.getByText(`${name}, borne haute de 58,5 à 65`)).toBeVisible();
    await expect(page.getByText(`discipline de ${unused} à rien`)).toBeVisible();
  } finally {
    sql(`delete from competitions where slug = '${competition}';
         delete from athletes where slug like '${competition}-%';
         delete from disciplines where name in ('${name}', '${unused}')`);
  }
});

test("an admin creates a discipline, then uses it for an event", async ({ page }) => {
  const tag = `${Date.now() % 1000000}`;
  const name = `Mile E2E ${tag}`;
  const competition = `e2e-disc-${tag}`;
  sql(`insert into competitions (slug, name, starts_on, ends_on)
       values ('${competition}', 'Test discipline ${tag}', '2099-07-01', '2099-07-02')`);
  const player = newPlayer("disc");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true
       where id = (select id from auth.users where email = '${player.email}')`);
  await passSecondFactor(page);

  await page.goto("/admin/disciplines");
  await page.getByText("+ Nouvelle discipline").click();
  // The page also lists each discipline's sheet form, whose fields can share words with these
  // labels: look only inside the creation form.
  const create = page
    .locator("form")
    .filter({ has: page.getByRole("button", { name: "Créer la discipline" }) });
  await create.getByLabel("Nom", { exact: true }).fill(name);
  await create.getByLabel("Famille").selectOption("middle");
  await create.getByLabel("Unité").selectOption("time");
  await create.getByLabel("Le meilleur").selectOption("lower");
  await create.getByLabel("Tolérance du prono de performance").fill("0,5");
  await create.getByRole("button", { name: "Créer la discipline" }).click();
  await expect(page.getByRole("status")).toContainText(`${name} est créée`);
  await expect(page.getByRole("button", { name })).toContainText("Tolérance ±0,50 s");

  await page.goto(`/admin/competitions/${competition}`);
  await page.getByLabel("Discipline").selectOption(name);
  await page.getByLabel("Catégorie").selectOption("M");
  await page.getByLabel("Horaire (heure de Paris)").fill("2099-07-01T20:00");
  await page.getByRole("button", { name: "Ajouter l'épreuve" }).click();
  await expect(page.getByRole("region", { name: "épreuves" })).toContainText(`${name} hommes`);

  sql(`delete from competitions where slug = '${competition}'`);
  sql(`delete from disciplines where name = '${name}'`);
});
