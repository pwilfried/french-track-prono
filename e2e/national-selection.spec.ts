import { expect, mainOf, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin enters the real selection, then the player sees who goes and their points (#2343)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-real-team-${tag}`;
  // A family name of letters only: a name holds no digit. The first names are far from each other,
  // a close one would be asked about; so would an unknown one of the same family (#2924).
  const family = `Z${[...tag].map((n) => "abcdefghij"[Number(n)]).join("")}`;
  const missing = `Inventée Q${family.slice(1)}`;
  const [ada, bea, tom] = [`Adalberta ${family}`, `Béatrix ${family}`, `Tom ${family}`];
  sql(`insert into athletes (slug, name, country_code, gender)
    values ('${slug}-ada', '${ada}', 'FRA', 'F'), ('${slug}-bea', '${bea}', 'FRA', 'F'),
           ('${slug}-tom', '${tom}', 'FRA', 'M')`);
  // A game locked yesterday.
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Mondiaux Retenus ${tag}', current_date + 60, current_date + 68)
      returning id
    )
    insert into national_team_games
      (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
       rare_below_percent, rare_min_players, final_points, published_at)
    select id, current_date - 9, now() - interval '1 day', 3, 1, 1, 2, 10, 50,
           '{8,7,6,5,4,3,2,1}', now() from c`);
  try {
    const player = newPlayer("retenus");
    await page.goto("/profil");
    await signUp(page, player);
    await page.waitForURL(/\/profil$/);
    const me = `(select id from auth.users where email = '${player.email}')`;
    sql(`insert into national_team_picks (competition_id, user_id, athlete_id)
      select c.id, ${me}, a.id from competitions c, athletes a
      where c.slug = '${slug}' and a.slug like '${slug}-%'`);
    sql(`update profiles set is_admin = true where id = ${me}`);
    await passSecondFactor(page);

    await page.goto(`/admin/competitions/${slug}`);
    await page
      .getByRole("region", { name: "À préparer en plus" })
      .getByRole("link", { name: /Ma sélection/ })
      .click();
    await expect(page.getByRole("heading", { name: "La vraie sélection" })).toBeVisible();
    await expect(page.getByText("1 joueur a fait la sienne.")).toBeVisible();

    // One name recognised, one almost, one the app does not know.
    const names = page.getByLabel("Colle les noms annoncés, un par ligne");
    await names.fill(`${ada}\nBéatrice ${family}\n${missing}`);
    await expect(page.getByRole("button", { name: "Encore 1 nom à vérifier" })).toBeDisabled();
    await page.getByRole("button", { name: `Oui, Béatrice ${family} est ${bea}` }).click();
    await page.getByRole("group", { name: missing }).getByLabel("Femme").check();
    await page.getByRole("button", { name: "Créer cet athlète" }).click();
    const read = page.getByRole("list", { name: "Les noms lus" });
    await expect(read).toContainText("3reconnus");
    const done = page.getByRole("status").filter({ hasText: "Sélection publiée" });
    await page.getByRole("button", { name: "Publier la sélection" }).click();
    await expect(done).toBeVisible();

    // The player: two of their three athletes go.
    await page.goto(`/competitions/${slug}`);
    const card = page
      .getByRole("region", { name: "Pour tout le championnat" })
      .getByRole("link", { name: /sélection/ });
    await expect(card).toContainText("2 sur 3 partent, 2 points.");
    await card.click();
    const main = mainOf(page);
    await expect(main.getByRole("heading", { name: "2 sur 3 partent" })).toBeVisible();
    await expect(main.getByText("2 points : 2 sélectionnés.")).toBeVisible();
    await expect(main.getByText("pas retenu", { exact: true })).toHaveCount(1);
    // One player only: a great absent would tell who they picked.
    await expect(main.getByText("Le grand absent")).toHaveCount(0);

    // A second wave: the list is still there, the points follow, and the Historique says it.
    await page.goto(`/admin/competitions/${slug}/selection`);
    await expect(names).toHaveValue(new RegExp(missing));
    await names.fill(`${ada}\n${bea}\n${tom}`);
    await expect(page.getByText(`la publication le retire : ${missing}.`)).toBeVisible();
    await page.getByRole("button", { name: "Publier à nouveau" }).click();
    await expect(done).toBeVisible();
    await page.goto(`/competitions/${slug}/selection`);
    await expect(main.getByText("3 points : 3 sélectionnés.")).toBeVisible();
    await page.goto("/admin/historique?type=results");
    const line = page
      .getByRole("listitem")
      .filter({ hasText: "Vraie sélection publiée" })
      .filter({ hasText: `1 athlète en plus : ${tom}` });
    await expect(line).toContainText(`1 athlète en moins : ${missing}`);
  } finally {
    sql(`delete from competitions where slug = '${slug}'`);
    sql(`delete from athletes where slug like '${slug}-%' or name = '${missing}'`);
  }
});
