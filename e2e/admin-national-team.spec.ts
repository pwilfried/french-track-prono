import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

/** A day of the calendar, `days` after today (UTC), as YYYY-MM-DD. */
const dayFromNow = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test("the admin sets the rules of « Ma sélection », then publishes them (#2342)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-selection-${tag}`;
  sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('${slug}', 'Mondiaux Équipe ${tag}', '${dayFromNow(300)}', '${dayFromNow(308)}')`);
  // Enough French athletes to fill a team, whatever the database already holds.
  sql(`insert into athletes (slug, name, country_code, gender)
    select '${slug}-' || g || n, 'Équipe ' || g || n || ' ${tag}', 'FRA', g
    from unnest(array['F', 'M']) g, generate_series(1, 5) n`);
  try {
    const admin = newPlayer("selection");
    await page.goto("/profil");
    await signUp(page, admin);
    await page.waitForURL(/\/profil$/);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
    );
    await passSecondFactor(page);

    await page.goto(`/admin/competitions/${slug}`);
    const line = page
      .getByRole("region", { name: "À préparer en plus" })
      .getByRole("link", { name: /Ma sélection/ });
    await expect(line).toContainText("À créer");
    await line.click();
    await expect(page.getByRole("heading", { name: "Ma sélection" })).toBeVisible();
    await expect(page.getByText(/athlètes français dans l'app/)).toBeVisible();
    await expect(page.getByRole("link", { name: /Voir les athlètes français/ })).toHaveAttribute(
      "href",
      "/admin/athletes?pays=FRA",
    );

    // A lock before the opening is refused, and what was typed stays.
    const publish = page.getByRole("button", { name: "Publier Ma sélection" });
    await page.getByLabel("Athlètes à choisir").fill("10");
    await page.getByLabel("Ouverture").fill(dayFromNow(200));
    await page.getByLabel("Verrou").fill(`${dayFromNow(190)}T23:59`);
    await publish.click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Le verrou vient après l'ouverture" }),
    ).toBeVisible();
    await expect(page.getByLabel("Athlètes à choisir")).toHaveValue("10");

    // A minimum per gender above half the team is refused.
    await page.getByLabel("Verrou").fill(`${dayFromNow(250)}T23:59`);
    await page.getByLabel("Minimum par sexe").fill("6");
    await publish.click();
    await expect(page.getByRole("alert").filter({ hasText: "impossible à tenir" })).toBeVisible();

    // The draft is kept.
    await page.getByLabel("Minimum par sexe").fill("4");
    await page.getByRole("button", { name: "Enregistrer le brouillon" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Brouillon enregistré" }),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Minimum par sexe")).toHaveValue("4");
    await expect(page.getByLabel("Verrou")).toHaveValue(`${dayFromNow(250)}T23:59`);

    // Publishing freezes everything.
    await publish.click();
    await expect(
      page.getByRole("status").filter({ hasText: "Ma sélection est publiée" }),
    ).toBeVisible();
    await expect(publish).toHaveCount(0);
    await expect(page.getByLabel("Minimum par sexe")).toHaveCount(0);

    await page.goto(`/admin/competitions/${slug}`);
    await expect(line).toContainText("Publié");
  } finally {
    sql(`delete from competitions where slug = '${slug}'`);
    sql(`delete from athletes where slug like '${slug}-%'`);
  }
});
