import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

test("an admin sets the value of a joker, the rules show it, and one tap puts it back", async ({
  page,
}) => {
  const admin = newPlayer("jokervalue");
  await page.goto("/connexion");
  await signUp(page, admin);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
  );
  await passSecondFactor(page);
  const reset = () => sql("update scoring_rules set value = 2 where key = 'joker_outsider'");
  reset();
  // Already locked: it keeps the value it had, so the rules tell the new one as a change to come.
  const locked = `joker-valeur-${Date.now()}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${locked}', 'Test ${locked}', current_date, current_date)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${locked}-100m', '100 m', 'F', now() - interval '1 hour', now() - interval '1 hour'
    from c`);
  try {
    await page.goto("/admin/jokers/pronos/outsider");
    const outsider = page.getByRole("group", { name: "Valeur du joker Outsider" });
    await expect(outsider).toContainText("La carte dit « Cote d'un autre athlète ×2 »");
    await outsider.getByRole("button", { name: "Monter la valeur de Outsider" }).click();
    await expect(outsider).toContainText("Avant ×2.");
    await expect(outsider).toContainText("×2,5");
    await outsider.getByRole("button", { name: /^Enregistrer/ }).click();
    await expect(outsider.getByRole("status")).toContainText("Enregistré : ×2,5.");

    // The rules tell the change before it starts.
    await page.goto("/regles");
    await expect(page.locator("#main")).toContainText("joker Outsider ×2,5 au lieu de ×2");

    await page.goto("/admin/jokers/pronos/outsider");
    await outsider.getByRole("button", { name: "Monter la valeur de Outsider" }).click();
    // The bound: ×3 at most.
    await expect(
      outsider.getByRole("button", { name: "Monter la valeur de Outsider" }),
    ).toBeDisabled();
    await outsider.getByRole("button", { name: /^Enregistrer/ }).click();
    await outsider.getByRole("button", { name: "Annuler" }).click();
    await expect(outsider).toContainText("La carte dit « Cote d'un autre athlète ×2,5 »");
    expect(sql("select value from scoring_rules where key = 'joker_outsider'")).toBe("2.5");
  } finally {
    reset();
    deleteCompetition(locked);
  }
});
