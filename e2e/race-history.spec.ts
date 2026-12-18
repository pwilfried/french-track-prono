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
    await page.getByLabel("Nom du meeting").fill(meeting);
    await page.getByLabel("Date", { exact: true }).fill("2025-06-01");
    await page.getByLabel("Niveau", { exact: true }).selectOption("diamond_league");
    await page.getByLabel("Format").selectOption("text");
    // The name as a timing sheet writes it: « NOM Prénom », then the events.
    const [first, last] = name.split(" ");
    await page
      .getByLabel("Une ligne par athlète : nom ; épreuve")
      .fill(`${last!.toUpperCase()} ${first};100 m\n${name};200 m\nInconnue Totale;100 m`);
    await page.getByRole("button", { name: "Voir l'aperçu" }).click();

    const report = page.getByRole("list", { name: "Athlètes lus" });
    await expect(report).toContainText(`Relié à ${name}`);
    await expect(report).toContainText("Inconnu du catalogue");
    await expect(page.getByText("1 relié · 1 inconnu · 1 doublon")).toBeVisible();
    await page.getByRole("button", { name: "Enregistrer le meeting" }).click();
    await expect(page).toHaveURL(/\/admin\/meetings\/[0-9a-f-]+\?enregistre=1$/);
    await expect(page.getByRole("heading", { name: meeting })).toBeVisible();

    await page.goto(`/admin/athletes/${slug}`);
    const races = page.getByRole("list", { name: "Courses par saison" });
    await expect(races).toContainText("Saison 2024-25 · 1 course");
    await expect(races).toContainText("Ligue de diamant : 1 course");

    // A correction by hand is kept apart.
    const correction = page.locator("#courses");
    await correction.getByLabel("Saison").selectOption("2025");
    await correction.getByLabel("Niveau").selectOption("diamond_league");
    await correction.getByLabel("Courses (0 à 30)").fill("3");
    await correction.getByRole("button", { name: "Corriger le compte" }).click();
    await expect(races).toContainText("Ligue de diamant : 3 courses (dont correction +2)");
  } finally {
    sql(`delete from race_history_meetings where name = '${meeting}'`);
    sql(`delete from athletes where slug = '${slug}'`);
  }
});
