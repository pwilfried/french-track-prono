import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin drops a meeting of the past and sees the race on the athlete page", async ({
  page,
}) => {
  // A failed run leaves its athlete and meeting behind (pre-production is never reset, #819).
  sql(`delete from race_history_meetings where name like 'Meeting passé e2e %'`);
  sql(`delete from athletes where slug like 'courses-e2e-%'`);
  const tag = `${Date.now() % 1000000}`;
  const slug = `courses-e2e-${tag}`;
  const name = `Coureuse Passée${tag.replace(/\d/g, (d) => "abcdefghij"[Number(d)]!)}`;
  const meeting = `Meeting passé e2e ${tag}`;
  sql(
    `insert into athletes (slug, name, country_code, gender) values ('${slug}', '${name}', 'FRA', 'F')`,
  );
  const admin = newPlayer("courses");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  try {
    await page.goto("/admin/meetings");
    // Scoped to the import form: the list of meetings below shares the page.
    const upload = page.getByRole("region", { name: "Déposer un meeting" });
    await upload.getByLabel("Nom du meeting").fill(meeting);
    await upload.getByLabel("Date", { exact: true }).fill("2025-06-01");
    await upload.getByLabel("Niveau").selectOption("diamond_league");
    await upload.getByLabel("Format").selectOption("text");
    // The name as a timing sheet writes it: « NOM Prénom », then the events.
    const [first, last] = name.split(" ");
    await upload
      .getByLabel("Une ligne par athlète : nom ; épreuve")
      .fill(`${last!.toUpperCase()} ${first};100 m\n${name};200 m\nInconnue Totale;100 m`);
    await upload.getByRole("button", { name: "Voir l'aperçu" }).click();

    const report = upload.getByRole("list", { name: "Athlètes lus" });
    await expect(report).toContainText(`Relié à ${name}`);
    await expect(report).toContainText("Inconnu du catalogue");
    const tiles = upload.getByRole("list", { name: "Résumé de la lecture" });
    await expect(tiles).toContainText("1 reconnu, relié");
    await expect(tiles).toContainText("1 inconnu");
    await expect(upload.getByText("1 doublon : une seule course chacun.")).toBeVisible();
    await upload.getByRole("button", { name: "Enregistrer le meeting" }).click();
    await expect(page).toHaveURL(/\/admin\/meetings\/[0-9a-f-]+\?enregistre=1$/);
    await expect(page.getByRole("heading", { name: meeting })).toBeVisible();

    await page.goto(`/admin/athletes/${slug}`);
    const races = page.getByRole("list", { name: "Courses par saison" });
    await expect(races).toContainText("Saison 2024-25 · 1 course");
    await expect(races).toContainText("Ligue de diamant : 1 course");

    // A correction by hand is kept apart.
    // Scoped to its form: the season list above is named « Courses par saison ».
    const correction = page
      .locator("#courses form")
      .filter({ has: page.getByRole("button", { name: "Corriger le compte" }) });
    await correction.getByRole("combobox", { name: /^Saison/ }).selectOption("2025");
    await correction.getByRole("combobox", { name: /^Niveau/ }).selectOption("diamond_league");
    await correction.getByLabel("Courses (0 à 30)").fill("3");
    await correction.getByRole("button", { name: "Corriger le compte" }).click();
    await expect(races).toContainText("Ligue de diamant : 3 courses (dont correction +2)");
  } finally {
    sql(`delete from race_history_meetings where name = '${meeting}'`);
    sql(`delete from athletes where slug = '${slug}'`);
  }
});

test("the admin creates an unknown athlete from the preview of a meeting", async ({ page }) => {
  sql(`delete from race_history_meetings where name like 'Meeting créé e2e %'`);
  sql(`delete from athletes where name like 'Creee Zzinventee%'`);
  const tag = `${Date.now() % 1000000}`;
  const letters = tag.replace(/\d/g, (d) => "abcdefghij"[Number(d)]!);
  const name = `Creee Zzinventee${letters}`;
  const meeting = `Meeting créé e2e ${tag}`;
  const admin = newPlayer("creation");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  try {
    await page.goto("/admin/meetings");
    const upload = page.getByRole("region", { name: "Déposer un meeting" });
    await upload.getByLabel("Nom du meeting").fill(meeting);
    await upload.getByLabel("Date", { exact: true }).fill("2025-06-01");
    await upload.getByLabel("Format").selectOption("text");
    await upload.getByLabel("Une ligne par athlète : nom ; épreuve").fill(`${name};100m Women;FRA`);
    await upload.getByRole("button", { name: "Voir l'aperçu" }).click();

    // Nothing is created by the preview.
    expect(sql(`select count(*) from athletes where name = '${name}'`)).toBe("0");
    await upload.getByRole("button", { name: `Créer ${name}` }).click();
    await expect(upload.getByText("Créé, compté dans la course")).toBeVisible();
    await upload.getByRole("button", { name: "Enregistrer le meeting" }).click();
    await expect(page).toHaveURL(/\/admin\/meetings\/[0-9a-f-]+\?enregistre=1&crees=1$/);
    expect(sql(`select count(*) from athletes where name = '${name}'`)).toBe("1");

    // « Annuler » takes back the athlete this save created, and the Historique keeps the trace.
    await page.getByRole("button", { name: "Annuler la création de 1 athlète" }).click();
    await expect(page).toHaveURL(/\?annule=1$/);
    expect(sql(`select count(*) from athletes where name = '${name}'`)).toBe("0");
  } finally {
    sql(`delete from race_history_meetings where name = '${meeting}'`);
    sql(`delete from athletes where name = '${name}'`);
  }
});

test("the admin confirms a name almost recognised in a meeting and the name is kept as a variant", async ({
  page,
}) => {
  sql(`delete from race_history_meetings where name like 'Meeting proche e2e %'`);
  sql(`delete from athletes where slug like 'proche-e2e-%'`);
  const tag = `${Date.now() % 1000000}`;
  const letters = tag.replace(/\d/g, (d) => "abcdefghij"[Number(d)]!);
  const known = `Proche Zzconnue${letters}`;
  const read = `Proche Zzconnuee${letters}`;
  const slug = `proche-e2e-${tag}`;
  const meeting = `Meeting proche e2e ${tag}`;
  const admin = newPlayer("proche");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  sql(
    `insert into athletes (slug, name, country_code, gender) values ('${slug}', '${known}', 'FRA', 'F')`,
  );
  await passSecondFactor(page);

  try {
    await page.goto("/admin/meetings");
    const upload = page.getByRole("region", { name: "Déposer un meeting" });
    await upload.getByLabel("Nom du meeting").fill(meeting);
    await upload.getByLabel("Date", { exact: true }).fill("2025-06-01");
    await upload.getByLabel("Format").selectOption("text");
    await upload.getByLabel("Une ligne par athlète : nom ; épreuve").fill(`${read};100m Women;FRA`);
    await upload.getByRole("button", { name: "Voir l'aperçu" }).click();

    await expect(upload.getByText(`${read} ressemble à ${known}`)).toBeVisible();
    await upload.getByRole("button", { name: `Oui, relier ${read}` }).click();
    await expect(upload.getByText("Reliée : le nom lu est gardé comme variante.")).toBeVisible();
    await upload.getByRole("button", { name: "Enregistrer le meeting" }).click();
    await expect(page).toHaveURL(/\/admin\/meetings\/[0-9a-f-]+\?enregistre=1$/);
    expect(sql(`select count(*) from athletes where name = '${read}'`)).toBe("0");
  } finally {
    sql(`delete from race_history_meetings where name = '${meeting}'`);
    sql(`delete from athletes where slug = '${slug}'`);
  }
});
