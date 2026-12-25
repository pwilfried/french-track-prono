import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { comingCompetition, deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

test("a visitor opens « C'est quoi ? » over the event page and closes it with Escape", async ({
  page,
}) => {
  const slug = comingCompetition(`e2e-sheet-${Date.now() % 1000000}`, 30);
  try {
    await page.goto(`/epreuves/${slug}-100m`);
    const open = page.getByRole("button", { name: "C'est quoi ? 100 m femmes" });
    await open.click();

    const sheet = page.getByRole("dialog", { name: "100 m femmes" });
    await expect(sheet.getByRole("img", { name: "Schéma : 100 m femmes" })).toBeVisible();
    await expect(sheet.getByText("100 m en ligne droite")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(open).toBeFocused();
  } finally {
    deleteCompetition(slug);
  }
});

test("an admin writes the sheet of a discipline and one of its records", async ({ page }) => {
  const tag = `${Date.now() % 1000000}`;
  const name = `Fiche E2E ${tag}`;
  sql(`insert into disciplines (name, family, unit, lower_is_better, tolerance)
       values ('${name}', 'middle', 'time', true, 0.5)`);
  try {
    const player = newPlayer("sheet");
    await page.goto("/profil");
    await signUp(page, player);
    await page.waitForURL(/\/profil$/);
    sql(`update profiles set is_admin = true
         where id = (select id from auth.users where email = '${player.email}')`);
    await passSecondFactor(page);

    await page.goto("/admin/disciplines");
    const card = page.getByRole("dialog", { name });
    await page.getByRole("button", { name }).click();
    await card.getByText("Fiche « C'est quoi ? » et records").click();

    const texts = card
      .locator("form")
      .filter({ has: page.getByRole("button", { name: "Enregistrer les textes" }) });
    await texts
      .getByLabel(`C'est quoi ? (${name}, 400 caractères au plus)`)
      .fill("Une course  de test.");
    await texts
      .getByLabel(`Conseil de prono (${name}, 300 caractères au plus)`)
      .fill("Vise le podium.");
    await texts.getByRole("button", { name: "Enregistrer les textes" }).click();
    await expect(texts.getByRole("status")).toHaveText("✓ Enregistré");

    const record = card.getByRole("group", { name: "Record du monde femmes" });
    await record.getByLabel(`Marque, Record du monde femmes (${name})`).fill("3:59,10");
    await record.getByLabel(`Année, Record du monde femmes (${name})`).fill("2026");
    await record
      .getByLabel(`Détenteur, Record du monde femmes (${name})`)
      .fill("Une Athlète (FRA)");
    await record.getByRole("button", { name: "Enregistrer le record" }).click();
    await expect(record.getByRole("status")).toHaveText("✓ Enregistré");

    // After a reload, the texts and the record are still there, with the date of the record.
    await page.reload();
    await page.getByRole("button", { name }).click();
    await card.getByText("Fiche « C'est quoi ? » et records").click();
    await expect(texts.getByLabel(`C'est quoi ? (${name}, 400 caractères au plus)`)).toHaveValue(
      "Une course de test.",
    );
    await expect(record.getByLabel(`Marque, Record du monde femmes (${name})`)).toHaveValue(
      "3:59.10",
    );
    await expect(record).toContainText("Mis à jour le");
  } finally {
    sql(`delete from disciplines where name = '${name}'`);
  }
});
