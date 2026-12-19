import { expect, test } from "./fixtures";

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
  await expect(main.getByText("Record", { exact: true })).toBeVisible();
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
