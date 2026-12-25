import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

/** An open « Ma sélection » of three athletes, one per gender at least; returns its slug. */
function createGame(tag: string) {
  const slug = `e2e-my-team-${tag}`;
  sql(`insert into athletes (slug, name, country_code, gender)
    select '${slug}-' || lower(who), who || ' Choix${tag}', 'FRA', g
    from (values ('Ada', 'F'), ('Bea', 'F'), ('Cléa', 'F'), ('Tom', 'M')) a(who, g)`);
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Mondiaux Choix ${tag}', current_date + 60, current_date + 68) returning id
    )
    insert into national_team_games
      (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
       rare_below_percent, rare_min_players, final_points, published_at)
    select id, current_date - 2, now() + interval '30 days', 3, 1, 1, 2, 10, 50,
           '{8,7,6,5,4,3,2,1}', now() from c`);
  return slug;
}

test("a player picks their French team from the competition page, then reads it once locked (#2098)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = createGame(tag);
  try {
    // A visitor signs in and comes back to the team.
    await page.goto(`/competitions/${slug}/selection`);
    await signUp(page, newPlayer("equipe"));
    await page.goto(`/competitions/${slug}`);
    const card = page
      .getByRole("region", { name: "Pour tout le championnat" })
      .getByRole("link", { name: /sélection/ });
    await expect(card).toContainText("Choisis 3 athlètes français avant");
    await card.click();
    await expect(page).toHaveURL(new RegExp(`/competitions/${slug}/selection`));

    const main = page.locator("main");
    const team = main.getByRole("region", { name: "Tes athlètes" });
    const list = main.getByRole("region", { name: "Athlètes français" });
    const pick = (who: string) => list.getByRole("button", { name: `Choisir ${who} Choix${tag}` });
    const says = (line: string) => main.getByRole("status").filter({ hasText: line });
    await expect(says("Il faut encore au moins 1 femme et 1 homme.")).toBeVisible();
    await list.getByRole("searchbox").fill(`choix${tag}`);
    await pick("Ada").click();
    await pick("Bea").click();
    // The last place is kept for a man.
    await expect(says("La dernière place est pour un homme.")).toBeVisible();
    await expect(pick("Cléa")).toBeDisabled();

    // Each pick is kept on its own.
    await page.reload();
    await expect(team.getByRole("button")).toHaveCount(2);
    await team.getByRole("button", { name: `Retirer Ada Choix${tag}` }).click();
    await expect(says("Il faut encore au moins 1 homme.")).toBeVisible();
    await list.getByRole("searchbox").fill(`choix${tag}`);
    await pick("Cléa").click();
    await pick("Tom").click();
    await expect(says("Complet et enregistré.")).toBeVisible();
    await expect(main.getByRole("button", { name: "Partager ma sélection" })).toBeVisible();
    await page.goto(`/competitions/${slug}`);
    await expect(card).toContainText("Ta sélection est complète.");

    // The lock passes while the page is open: the pick is refused and undone.
    await page.goto(`/competitions/${slug}/selection`);
    await expect(team.getByRole("button")).toHaveCount(3);
    sql(`alter table national_team_games disable trigger national_team_frozen;
      update national_team_games set lock_at = now() - interval '1 minute'
      where competition_id = (select id from competitions where slug = '${slug}');
      alter table national_team_games enable trigger national_team_frozen`);
    await team.getByRole("button", { name: `Retirer Tom Choix${tag}` }).click();
    await expect(main.getByRole("alert").filter({ hasText: "Trop tard" })).toBeVisible();

    await page.goto(`/competitions/${slug}/selection`);
    await expect(main.getByText("Ta sélection est complète.")).toBeVisible();
    await expect(team.getByRole("listitem")).toHaveCount(3);
    await expect(main.getByRole("button")).toHaveCount(0);
    await page.goto(`/competitions/${slug}`);
    await expect(card).toContainText("Fermé : revois ta sélection.");
  } finally {
    sql(`delete from competitions where slug = '${slug}'`);
    sql(`delete from athletes where slug like '${slug}-%'`);
  }
});
