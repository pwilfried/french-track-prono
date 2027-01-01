import { expect, mainOf, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin sees a suggested Manager price on the athlete page and takes it", async ({
  page,
}) => {
  // A failed run leaves its athlete behind (pre-production is never reset, #819).
  sql(`delete from athletes where slug like 'e2e-prix-propose-%'`);
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-prix-propose-${tag}`;
  sql(
    `insert into athletes (slug, name, country_code, gender) values ('${slug}', 'Prix Proposé ${tag}', 'FRA', 'F')`,
  );
  sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
       select id, '100 m', true from athletes where slug = '${slug}'`);
  sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date)
       select id, '100 m', 'sb', '10.95', 10.95, current_date - 30 from athletes where slug = '${slug}'`);
  const admin = newPlayer("prix");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  try {
    await page.goto(`/admin/athletes/${slug}`);
    const fitPrice = await page.getByText(/^Prix proposé : \d+$/).textContent();
    await expect(page.getByText(/Meilleure marque des 12 derniers mois : 10\.95/)).toBeVisible();
    // The detail of the price (#1265): the level on the curve, and no race known for a new athlete.
    await expect(page.getByText(/^Niveau : [\d,]+ cr\. sur la courbe\./)).toBeVisible();
    await expect(page.getByText(/Aucune course connue : × 0,8\./)).toBeVisible();

    // Injured: the suggestion changes, the typed price does not.
    await page.getByLabel("État").selectOption("doubtful");
    await page.getByRole("button", { name: "Enregistrer l'état" }).click();
    await expect(mainOf(page).getByRole("status")).toHaveText("Enregistré.");
    await expect(page.getByLabel("État")).toHaveValue("doubtful");
    const suggested = page.getByText(/^Prix proposé : \d+$/);
    await expect(suggested).not.toHaveText(fitPrice ?? "");
    await expect(page.getByLabel("Prix (crédits)")).toHaveValue("");

    const price = (await suggested.textContent())?.replace(/\D/g, "") ?? "";
    await page.getByRole("button", { name: "Reprendre ce prix" }).click();
    await expect(page.getByLabel("Prix (crédits)")).toHaveValue(price);
    await expect(page.getByRole("button", { name: "Reprendre ce prix" })).toHaveCount(0);
  } finally {
    sql(`delete from athletes where slug = '${slug}'`);
  }
});

test("the admin reads every Manager price on the Cotes screen, with its detail", async ({
  page,
}) => {
  sql(`delete from athletes where slug like 'e2e-cote-ecran-%'`);
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-cote-ecran-${tag}`;
  const name = `Cote Écran ${tag}`;
  sql(
    `insert into athletes (slug, name, country_code, gender) values ('${slug}', '${name}', 'FRA', 'F')`,
  );
  sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
       select id, '100 m', true from athletes where slug = '${slug}'`);
  sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date)
       select id, '100 m', 'sb', '10.95', 10.95, current_date - 30 from athletes where slug = '${slug}'`);
  // A Diamond League makes the athlete eligible; the other one only ran a French championship (#2520).
  const other = `Sans Course ${tag}`;
  sql(`insert into athletes (slug, name, country_code, gender)
       values ('${slug}-france', '${other}', 'FRA', 'F')`);
  sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
       select id, '100 m', true from athletes where slug = '${slug}-france'`);
  sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date)
       select id, '100 m', 'sb', '11.20', 11.20, current_date - 30 from athletes where slug = '${slug}-france'`);
  sql(`insert into athlete_race_adjustments (athlete_id, season, race_level, delta)
       select id, season_of(current_date),
              case when slug = '${slug}' then 'diamond_league' else 'france_elite' end, 1
       from athletes where slug like '${slug}%'`);
  const admin = newPlayer("cotes");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  try {
    await page.goto("/admin/manager");
    // The page is held back: the tab tapped says at once that it loads (#2653).
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/admin\/manager\/cotes/, async (route) => {
      await held;
      await route.continue();
    });
    const tab = page
      .getByRole("tablist", { name: "Sections Manager" })
      .getByRole("tab", { name: "Cotes" });
    await tab.click();
    await expect(tab).toContainText("Chargement de la page…");
    release();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cotes");
    await expect(tab).not.toContainText("Chargement");
    await page.unroute(/\/admin\/manager\/cotes/);
    await expect(page.getByRole("region", { name: "Courbe de prix" })).toContainText("Plafond");

    // Without a price yet, the athlete is among those that change; every one is shown at once.
    await page.goto("/admin/manager/cotes?vue=changent&n=20000");
    const views = page.getByRole("navigation", { name: "Athlètes affichés" });
    const filters = page.getByText(/^Filtres : /);
    await expect(filters).toHaveText(/^Filtres : Qui changent \(\d+\)$/);
    await filters.click();
    await expect(views.getByRole("link", { name: /^Qui changent/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const row = page.getByRole("listitem").filter({ hasText: name });
    await row.getByText(name).click();
    await expect(row.getByText("Niveau")).toBeVisible();
    await expect(row.getByText(/^aucune course, × 0,8$/)).toBeVisible();
    await expect(page.getByText(other)).toHaveCount(0);

    // The bulk apply asks first; cancelled, nothing changes (other tests share the database).
    await page
      .getByRole("button", { name: /^Appliquer (les \d+ prix suggérés|le prix suggéré)$/ })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Les athlètes déjà achetés ne bougent pas.");
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    expect(
      sql(`select coalesce(manager_price::text, 'none') from athletes where slug = '${slug}'`),
    ).toBe("none");

    // Without a big race: out of the default list, shown by a choice of « Filtres », with the reason.
    await page.goto("/admin/manager/cotes?n=20000");
    await expect(page.getByText(name)).toBeVisible();
    await expect(page.getByText(other)).toHaveCount(0);
    await page.getByText(/^Filtres : /).click();
    await views.getByRole("link", { name: /^Sans grande course/ }).click();
    await expect(page).toHaveURL(/vue=sans-course/);
    await page.goto("/admin/manager/cotes?vue=sans-course&n=20000");
    const left = page.getByRole("listitem").filter({ hasText: other });
    await expect(left).toContainText("ni Ligue de diamant, ni championnat, ni Tour Gold");
    await expect(page.getByText(name)).toHaveCount(0);
  } finally {
    sql(`delete from athletes where slug like '${slug}%'`);
  }
});
