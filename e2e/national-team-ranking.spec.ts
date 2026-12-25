import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

/**
 * A locked « Ma sélection » of a running championship: Ada, Bea and Tom, a final of the 100 m
 * without a result yet. Returns its slug.
 */
function createGame(tag: string) {
  const slug = `e2e-team-rank-${tag}`;
  sql(`insert into athletes (slug, name, country_code, gender)
    select '${slug}-' || lower(who), who || ' Rang${tag}', 'FRA', g
    from (values ('Ada', 'F'), ('Bea', 'F'), ('Tom', 'M')) a(who, g)`);
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Mondiaux Rang ${tag}', current_date - 1, current_date + 7) returning id
    ), g as (
      insert into national_team_games
        (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
         rare_below_percent, rare_min_players, final_points, published_at)
      select id, current_date - 30, now() - interval '9 days', 2, 0, 1, 2, 10, 50,
             '{8,7,6,5,4,3,2,1}', now() from c
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
      select id, '${slug}-100', '100 m', 'F', now() - interval '1 hour', now() - interval '1 hour',
             'final' from c returning id
    )
    insert into entries (event_id, athlete_id)
    select e.id, a.id from e, athletes a where a.slug like '${slug}-%'`);
  return slug;
}

/** The result of the final, replacing the previous one: the athletes with their places. */
function enterResult(slug: string, places: Record<string, number>) {
  const event = `(select id from events where slug = '${slug}-100')`;
  sql(`delete from event_performances where event_id = ${event}`);
  const values = Object.entries(places).map(([who, place]) => `('${who}', ${place})`);
  sql(`insert into event_performances (event_id, athlete_id, place, mark)
    select ${event}, a.id, r.place, '11.00' from (values ${values.join(", ")}) r(who, place)
    join athletes a on a.slug = '${slug}-' || r.who`);
}

test("a player follows the points of their French team and opens the team of a league mate (#2344)", async ({
  page,
  browser,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = createGame(tag);
  const league = `Potes ${tag}`;
  const [ana, bob] = [newPlayer("rangana"), newPlayer("rangbob")];
  const idOf = (player: { email: string }) =>
    `(select id from auth.users where email = '${player.email}')`;
  const other = await browser.newContext();
  try {
    await page.goto(`/competitions/${slug}/selection`);
    await signUp(page, ana);
    const bobPage = await other.newPage();
    await bobPage.goto("/profil");
    await signUp(bobPage, bob);
    await bobPage.waitForURL(/\/profil$/);
    // Ana: Ada and Tom. Bob: Bea and Tom. A league of the two.
    for (const [player, who] of [
      [ana, "ada"],
      [ana, "tom"],
      [bob, "bea"],
      [bob, "tom"],
    ] as const) {
      sql(`insert into national_team_picks (competition_id, user_id, athlete_id)
        select c.id, ${idOf(player)}, a.id from competitions c, athletes a
        where c.slug = '${slug}' and a.slug = '${slug}-${who}'`);
    }
    const leagueId = sql(`insert into leagues (name, owner_id)
      values ('${league}', ${idOf(ana)}) returning id`);
    sql(`insert into league_members (league_id, user_id, role)
      values ('${leagueId}', ${idOf(ana)}, 'owner'), ('${leagueId}', ${idOf(bob)}, 'member')`);

    // No result yet, then Bea 2nd and Ada 5th.
    const main = page.locator("main");
    await page.goto(`/competitions/${slug}/selection`);
    await expect(main.getByText("Ta sélection est complète.")).toBeVisible();
    enterResult(slug, { bea: 2, ada: 5 });
    await page.goto(`/competitions/${slug}`);
    const card = page
      .getByRole("region", { name: "Pour tout le championnat" })
      .getByRole("link", { name: /sélection/ });
    await expect(card).toContainText("4 points pour l'instant.");
    await card.click();
    await expect(main.getByText("Tes 2 ont rapporté 4 des 11 points de la France.")).toBeVisible();
    await expect(main.getByText(`2e sur 2 joueurs, 2e dans ${league}`)).toBeVisible();
    await expect(main.getByRole("region", { name: "Tes points" })).toContainText("5e du 100 m");
    await expect(main.getByRole("region", { name: "Les 7 points oubliés" })).toContainText("Bea");

    // Every player, then the league, whose lines open a team.
    await main.getByRole("link", { name: "Voir le classement" }).click();
    const ranking = main.getByRole("list", { name: "Classement de Ma sélection" });
    await expect(ranking.getByRole("listitem")).toHaveCount(2);
    await expect(ranking.getByRole("link")).toHaveCount(0);
    await main.getByLabel("Afficher").selectOption({ label: league });
    await expect(page).toHaveURL(new RegExp(`ligue=${leagueId}`));
    await ranking.getByRole("link", { name: new RegExp(bob.pseudo) }).click();
    await expect(main.getByRole("heading", { name: bob.pseudo })).toBeVisible();
    await expect(main.getByRole("heading", { name: "1 en commun" })).toBeVisible();
    await expect(main.getByRole("region", { name: "Son autre choix" })).toContainText("Bea");
    const mateUrl = page.url();

    // A corrected result moves the ranking at once.
    enterResult(slug, { ada: 1, bea: 5 });
    await page.goto(`/competitions/${slug}/selection`);
    await expect(main.getByText(`1er sur 2 joueurs, 1er dans ${league}`)).toBeVisible();

    // Who is not in the league does not read its teams, even with the address.
    sql(`update league_memberships set left_at = now()
      where league_id = '${leagueId}' and user_id = ${idOf(bob)}`);
    await bobPage.goto(mateUrl.replace(/[^/]+$/, sql(`select ${idOf(ana)}`)));
    await expect(bobPage.getByRole("heading", { name: "1 en commun" })).toHaveCount(0);
    await expect(bobPage.getByText(`Ada Rang${tag}`)).toHaveCount(0);
  } finally {
    await other.close();
    sql(`delete from leagues where name = '${league}'`);
    sql(`delete from competitions where slug = '${slug}'`);
    sql(`delete from athletes where slug like '${slug}-%'`);
  }
});
