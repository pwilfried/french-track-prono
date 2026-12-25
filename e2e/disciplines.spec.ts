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
