import { expect, mainOf, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";

// Two athletes of the test's own, priced (pre-production is never reset: a failed run's are
// deleted first).
const tag = `annuaire${Date.now().toString(36)}`;
const cleanUp = () => sql(`delete from athletes where slug like 'e2e-annuaire%'`);

test.beforeAll(() => {
  cleanUp();
  sql(`with a as (
         insert into athletes (slug, name, country_code, gender, manager_price) values
           ('e2e-${tag}-une', 'Une ${tag}', 'FRA', 'F', 31),
           ('e2e-${tag}-deux', 'Deux ${tag}', 'KEN', 'M', 14)
         returning id, slug)
       insert into athlete_disciplines (athlete_id, discipline, is_primary)
       select id, case when slug like '%-une' then '100 m' else 'Lancer du poids' end, true from a`);
});
test.afterAll(cleanUp);

test("a visitor searches the athletes, filters them, opens one and comes back to the list", async ({
  page,
}) => {
  await page.goto(`/athletes?q=${tag}`);
  const rows = mainOf(page)
    .locator("ul")
    .getByRole("link", { name: new RegExp(tag) });
  await expect(rows).toHaveCount(2);
  // The most expensive first.
  await expect(rows.first()).toHaveAccessibleName(new RegExp(`Une ${tag}.*cote 31 crédits`));

  // The filters open in a sheet; the choice goes into the address.
  await page.getByRole("button", { name: "Filtres" }).click();
  const sheet = page.getByRole("dialog", { name: "Filtres" });
  await sheet.getByRole("button", { name: "Hommes" }).click();
  await sheet.getByRole("button", { name: "Voir les athlètes" }).click();
  await expect(page).toHaveURL(/sexe=M/);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAccessibleName(new RegExp(`Deux ${tag}`));
  await expect(page.getByRole("button", { name: "Filtres, 1 actif" })).toBeVisible();

  // The page of the athlete says where its back link leads, and leads there, filters kept.
  await rows.first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Deux ${tag}`);
  await page.getByRole("link", { name: "Retour aux athlètes" }).click();
  await expect(page).toHaveURL(new RegExp(`/athletes\\?q=${tag}&sexe=M$`));

  // Nobody at a name: the way out.
  await page.goto(`/athletes?q=${tag}zzz`);
  await expect(page.getByRole("heading", { name: "Personne à ce nom" })).toBeVisible();
  await page.getByRole("link", { name: "Effacer la recherche" }).click();
  await expect(page).toHaveURL(/\/athletes$/);
});
