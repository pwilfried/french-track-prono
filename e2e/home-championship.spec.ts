import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

test("the home reminds a player of the championship games until they are filled (#2345)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-home-games-${tag}`;
  const name = `Mondiaux Accueil ${tag}`;
  // Locks in two hours: before any other game of the database, so this championship is the one shown.
  sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('${slug}', '${name}', current_date + 60, current_date + 68)`);
  sql(`insert into athletes (slug, name, country_code, gender)
    values ('${slug}-ada', 'Ada Accueil${tag}', 'FRA', 'F')`);
  sql(`insert into national_team_games
      (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
       rare_below_percent, rare_min_players, final_points, published_at)
    select id, current_date - 2, now() + interval '2 hours', 1, 0, 1, 2, 10, 50,
           '{8,7,6,5,4,3,2,1}', now() from competitions where slug = '${slug}'`);
  try {
    await page.goto("/connexion");
    await signUp(page, newPlayer("accueil"));
    await page.goto("/");
    const card = page.getByRole("region", { name });
    const line = card.getByRole("link", { name: /Fais ta sélection/ });
    await expect(line).toContainText("0 athlète sur 1");
    await expect(line).toContainText("avant le verrou");
    await line.click();
    await expect(page).toHaveURL(new RegExp(`/competitions/${slug}/selection`));

    const list = page.locator("main").getByRole("region", { name: "Athlètes français" });
    await list.getByRole("searchbox").fill(`accueil${tag}`);
    await list.getByRole("button", { name: `Choisir Ada Accueil${tag}` }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Complet et enregistré." }),
    ).toBeVisible();

    // Filled: neither card nor title.
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(card).toHaveCount(0);
  } finally {
    sql(`delete from competitions where slug = '${slug}'`);
    sql(`delete from athletes where slug = '${slug}-ada'`);
  }
});
