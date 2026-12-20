import { expect, test } from "./fixtures";
import { sql } from "../src/infra/contract/database";

test("a visitor opens an athlete from an event, reads their records and comes back", async ({
  page,
}) => {
  await page.goto("/epreuves/f-100m");
  await page.getByRole("link", { name: "Sha'Carri Richardson" }).first().click();

  await expect(page).toHaveURL(/\/athletes\/sha-carri-richardson\?from=/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sha'Carri Richardson");
  // The page of the game direction (#1345): her singlet, never a photo; the seed's result gave
  // her a personal best in the 100 m, in the Record tile.
  const main = page.locator("main");
  await expect(main.locator("svg[data-country='USA']").first()).toBeVisible();
  await expect(main.getByText("PB", { exact: true })).toBeVisible();
  await expect(main).toContainText(/\d+\.\d{2}/);
  await expect(main.getByRole("heading", { name: "Sa participation" })).toBeVisible();
  await expect(page.getByText("Dernières épreuves")).toHaveCount(0);
  // No age and no birth date, even when Wikidata gave one (#1197). The Wikipedia link depends on
  // the data (pre-production's Wikidata sync gave her a page), so it is not asserted here.
  await expect(page.getByText(/naissance|\d+ ans\b/i)).toHaveCount(0);

  await page.getByRole("link", { name: "Retour à mon podium" }).click();
  await expect(page).toHaveURL(/\/epreuves\/f-100m(#podium)?$/);
});

test("an unknown athlete gives the not-found page", async ({ page }) => {
  // The loading skeleton streams first, so the status is already 200 (#1856): check the page.
  await page.goto("/athletes/no-such-athlete");
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
});

test("an athlete sheet shows the PB of each surface, and only the surfaces with a mark (#1968)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}${Math.floor(Math.random() * 1000)}`;
  const both = { name: `Surfaces E2E ${tag}`, slug: `surfaces-e2e-${tag}` };
  const outdoorOnly = { name: `Plein air E2E ${tag}`, slug: `plein-air-e2e-${tag}` };
  // A failed run leaves its athletes behind (pre-production is never reset, #819).
  sql(`delete from athletes where slug like 'surfaces-e2e-%' or slug like 'plein-air-e2e-%'`);
  for (const athlete of [both, outdoorOnly]) {
    sql(`insert into athletes (slug, name, country_code, gender)
      values ('${athlete.slug}', '${athlete.name}', 'FRA', 'F')`);
    sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
      select id, '400 m', true from athletes where slug = '${athlete.slug}'`);
  }
  sql(`insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value, source)
    select id, '400 m', 'pr', 'outdoor', '51.20', 51.20, 'admin' from athletes where slug = '${both.slug}'
    union all
    select id, '400 m', 'pr', 'indoor', '52.30', 52.30, 'admin' from athletes where slug = '${both.slug}'
    union all
    select id, '400 m', 'pr', 'outdoor', '53.40', 53.40, 'admin' from athletes where slug = '${outdoorOnly.slug}'`);
  try {
    await page.goto(`/athletes/${both.slug}`);
    const main = page.locator("main");
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(both.name);
    await expect(main.locator('[aria-label="record perso plein air : 51.20"]')).toBeVisible();
    await expect(main.locator('[aria-label="record perso salle : 52.30"]')).toBeVisible();

    await page.goto(`/athletes/${outdoorOnly.slug}`);
    await expect(page.locator("main").getByRole("heading", { level: 1 })).toHaveText(
      outdoorOnly.name,
    );
    await expect(
      page.locator("main").locator('[aria-label="record perso plein air : 53.40"]'),
    ).toBeVisible();
    await expect(page.locator("main").locator('[aria-label^="record perso salle"]')).toHaveCount(0);
  } finally {
    sql(`delete from athletes where slug in ('${both.slug}', '${outdoorOnly.slug}')`);
  }
});
