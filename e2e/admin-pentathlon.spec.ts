import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

/** A day of the calendar, `days` after today (UTC), as YYYY-MM-DD. */
const dayFromNow = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test("the admin sets the five pentathlon questions, sees them as a player, then publishes them (#2339)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-penta-${tag}`;
  const startsOn = dayFromNow(300);
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Mondiaux E2E ${tag}', '${startsOn}', '${startsOn}')
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${slug}-100m', '100 m', 'F', '${startsOn}T16:35:00Z', '${startsOn}T16:30:00Z'
    from c`);
  try {
    const admin = newPlayer("penta");
    await page.goto("/profil");
    await signUp(page, admin);
    await page.waitForURL(/\/profil$/);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
    );
    await passSecondFactor(page);

    // The line of the competition sheet, in « À préparer en plus ».
    await page.goto(`/admin/competitions/${slug}`);
    const extras = page.getByRole("region", { name: "À préparer en plus" });
    const line = extras.getByRole("link", { name: /Pentathlon/ });
    await expect(line).toContainText("À créer");
    await line.click();
    await expect(page.getByRole("heading", { name: "Pentathlon" })).toBeVisible();
    // The thousands separator is a narrow no-break space (U+202F), hence `\s`.
    await expect(page.getByText(/5\s000 points en tout/)).toBeVisible();

    // Zero points are refused with the question at fault; the total follows the fields.
    await page.locator("#points-0").fill("0");
    await expect(page.getByText(/4\s000 points en tout/)).toBeVisible();
    await page.getByRole("button", { name: "Publier le pentathlon" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Question 1 :" })).toBeVisible();

    await page.locator("#points-0").fill("1500");
    await page.locator("#label-0").fill("Combien de médailles pour la France à Pékin ?");
    await page.getByRole("button", { name: "Voir comme un joueur" }).click();
    await expect(page).toHaveURL(/\/pentathlon\?apercu=1/);
    await expect(page.getByText("Combien de médailles pour la France à Pékin ?")).toBeVisible();
    await expect(page.getByText("Trois ou plus")).toBeVisible();
    await page.getByRole("link", { name: "Retour au réglage" }).click();

    // The draft is kept; publishing freezes it.
    await expect(page.locator("#label-0")).toHaveValue(
      "Combien de médailles pour la France à Pékin ?",
    );
    await page.getByRole("button", { name: "Publier le pentathlon" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Pentathlon publié" })).toBeVisible();
    await expect(page.getByText(/5\s500 points en tout/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Publier le pentathlon" })).toHaveCount(0);

    await page.goto(`/admin/competitions/${slug}`);
    await expect(
      page
        .getByRole("region", { name: "À préparer en plus" })
        .getByRole("link", { name: /Pentathlon/ }),
    ).toContainText("Publié");
  } finally {
    sql(`delete from competitions where slug = '${slug}'`);
  }
});
