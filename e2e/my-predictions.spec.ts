import { expect, mainOf, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { deleteCompetition, enterResult } from "./competitions";
import { newPlayer, signUp } from "./players";

test("tonight's finals are chained from « À jouer », placed, then scored; another player never sees the podiums (#1347, #1445)", async ({
  page,
  browser,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const competitionName = `Meeting Pronos ${tag}`;
  const competitionSlug = `my-predictions-${tag}`;
  const names = ["Alpha", "Bravo", "Charlie"].map((n) => `${n} Pronos ${tag}`);
  const ids = names.map((name, n) =>
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('e2e-my-predictions-${n}-${tag}', '${name}', 'FRA', 'F') returning id`),
  );
  // A competition of its own: two finals of one evening, played by a league of the test's own
  // (below). « À jouer » then holds the finals of the player's leagues only, whatever the other
  // open finals of the base and the hour of the run (#1815: without a league, it showed the next
  // evening of the whole base, a demo final locking first at 20:40 Paris).
  const competition = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('${competitionSlug}', '${competitionName}', current_date, current_date + 1)
    returning id`);
  const final = (discipline: string, slug: string, minutes: number) => {
    const lock = `now() + interval '${minutes} minutes'`;
    const event =
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      values ('${competition}', '${slug}', '${discipline}', 'F',
              ${lock} + interval '10 minutes', ${lock})
      returning id`);
    sql(`insert into entries (event_id, athlete_id)
         select '${event}', id from athletes where slug like 'e2e-my-predictions-_-${tag}'`);
    return event;
  };
  const slug100 = `my-predictions-100-${tag}`;
  const slug200 = `my-predictions-200-${tag}`;
  // Within the next hour: the reader keeps the 200 open finals that lock first.
  const event100 = final("100 m", slug100, 20);
  final("200 m", slug200, 21);
  const name100 = /100\s+m femmes/;
  const name200 = /200\s+m femmes/;
  // A league counting the test's competition only, which both players join (deleted at the end).
  let league = "";
  const joinLeague = (userId: string) =>
    sql(`insert into league_members (league_id, user_id, role)
         values ('${league}', '${userId}', 'member')`);

  try {
    const player = newPlayer("my-predictions");
    await page.goto("/connexion?next=/mes-pronos");
    await signUp(page, player);
    const userId = sql(`select id from auth.users where email = '${player.email}'`);
    league = sql(`with l as (
        insert into leagues (name, owner_id) values ('Ligue Pronos ${tag}', '${userId}')
        returning id
      ), m as (
        insert into league_members (league_id, user_id, role) select id, '${userId}', 'owner' from l
      ), c as (
        insert into league_competitions (league_id, competition_id) select id, '${competition}' from l
      )
      select id from l`);

    // « Mes pronos » is reached from the rail of the « Compétitions » tab, the dot counting the
    // finals to do within 24 hours.
    await page.goto("/competitions");
    const rail = page.getByRole("navigation", { name: "Le jeu" });
    await rail.getByRole("link", { name: /Mes pronos.*à pronostiquer dans les 24 h/ }).click();
    await page.waitForURL(/\/mes-pronos/);

    // « À jouer » holds the finals of the player's league, the test's own (#1738, #1842); the
    // chain starts from the URL « Choisir mes finales » builds (#1445).
    const chips = page.getByRole("navigation", { name: "Mes pronos à afficher" });
    await chips.getByRole("link", { name: /^À jouer/ }).click();
    await page.waitForURL(/puce=a-jouer/);
    await page.goto("/mes-pronos?puce=a-jouer&tout=1");
    await expect(mainOf(page).locator(`a[href="/epreuves/${slug100}"]`)).toHaveCount(1, {
      timeout: 15_000,
    });
    // Every other open final stays one tap away (#1738).
    await expect(
      page.getByRole("link", { name: "Voir toutes les finales ouvertes" }),
    ).toHaveAttribute("href", "/competitions");
    await page.goto(
      `/epreuves/${slug100}?${new URLSearchParams({ soiree: `${slug100},${slug200}` })}`,
    );
    for (const [slug, next] of [
      [slug100, new RegExp(`/epreuves/${slug200}\\?soiree=`)],
      [slug200, /\/mes-pronos\?puce=a-jouer$/],
    ] as const) {
      await page.waitForURL(new RegExp(`/epreuves/${slug}\\?soiree=`));
      // By name, in podium order: the start list has no guaranteed order, and the results below
      // are the same three athletes in the same order (#1507).
      for (const name of names) {
        await page.locator("li > button[aria-pressed]").filter({ hasText: name }).click();
      }
      const save = page.getByRole("button", { name: "Enregistrer mon podium" });
      await save.scrollIntoViewIfNeeded();
      await save.click();
      // A player in a league is offered to count the podium there; the chain goes on once the
      // sheet is closed (#1068, #1445).
      await page
        .getByRole("dialog", { name: "Ajouter ce prono à mes ligues" })
        .getByRole("button", { name: "Plus tard" })
        .click();
      await page.waitForURL(next);
    }

    // « Posés »: both podiums, editable until the lock.
    await page.goto("/mes-pronos?puce=poses");
    const placed = mainOf(page).locator("ul > li").filter({ hasText: name100 });
    await expect(placed).toContainText(names[0]!);
    await expect(placed).toContainText("Modifiable jusqu'à");
    await expect(placed.getByRole("link", { name: "Modifier" })).toHaveAttribute(
      "href",
      `/epreuves/${slug100}`,
    );
    await expect(mainOf(page).locator("ul > li").filter({ hasText: name200 })).toBeVisible();

    // Another player, before the lock: their « Mes pronos » never holds the first one's podiums,
    // and the finals are still to do for them.
    const other = await browser.newContext();
    try {
      const otherPage = await other.newPage();
      await otherPage.goto("/connexion?next=/mes-pronos");
      const otherPlayer = newPlayer("my-predictions-other");
      await signUp(otherPage, otherPlayer);
      joinLeague(sql(`select id from auth.users where email = '${otherPlayer.email}'`));
      await otherPage.goto("/mes-pronos?puce=poses");
      await expect(otherPage.getByText("Aucun prono en attente de résultat.")).toBeVisible();
      await otherPage.goto("/mes-pronos?puce=a-jouer&tout=1");
      await expect(mainOf(otherPage).locator(`a[href="/epreuves/${slug100}"]`)).toHaveCount(1);
      await expect(mainOf(otherPage).locator("ul > li").filter({ hasText: names[0]! })).toHaveCount(
        0,
      );
    } finally {
      await other.close();
    }

    // The 100 m locks, its result comes in and the points are computed (as the back-office does).
    sql(`update events set lock_at = now() - interval '1 minute' where id = '${event100}'`);
    sql(`insert into results (event_id, athlete_id, rank) values
      ('${event100}', '${ids[0]}', 1), ('${event100}', '${ids[1]}', 2), ('${event100}', '${ids[2]}', 3)`);
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
      values ('${userId}', '${competition}', '${event100}', 'prediction', 12, 'prediction',
              '{"reasons":[{"kind":"exact","slot":1},{"kind":"exact","slot":2},{"kind":"exact","slot":3},{"kind":"perfect_podium"}]}'::jsonb)`);

    // « Corrigés », reached by the old « Mes points » link, the competition kept: the podium with
    // its points and why, and the total of the evening.
    await page.goto(`/mes-points?competition=${competitionSlug}`);
    await page.waitForURL(
      new RegExp(`/mes-pronos\\?puce=corriges&competition=${competitionSlug}$`),
    );
    const scored = mainOf(page)
      .locator("li")
      .filter({
        has: page.locator(`a[href="/epreuves/${slug100}"]`),
      });
    await expect(scored).toContainText("+12 pts");
    await expect(scored).toContainText("Podium parfait");
    await expect(scored.getByText("bonne place")).toHaveCount(3);
    // No more in « Posés »: only the 200 m waits for its result.
    await page.goto("/mes-pronos?puce=poses");
    await expect(mainOf(page).locator("ul > li").filter({ hasText: name200 })).toBeVisible();
    await expect(mainOf(page).locator("ul > li").filter({ hasText: name100 })).toHaveCount(0);
  } finally {
    if (league) sql(`delete from leagues where id = '${league}'`);
    deleteCompetition(competitionSlug);
    sql(`delete from athletes where slug like 'e2e-my-predictions-_-${tag}'`);
  }
});

test("a final waiting for its heat is neither to play on the home nor in « Mes pronos », until the result of the heat (#3145)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `waiting-final-${tag}`;
  const name = `Tours Pronos ${tag}`;
  const player = newPlayer("waiting-final");
  try {
    // A competition of its own, in a league of the player's own: « À jouer » holds nothing else.
    sql(`with c as (
        insert into competitions (slug, name, starts_on, ends_on)
        values ('${slug}', '${name}', current_date, current_date + 1) returning id
      )
      insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
      select c.id, '${slug}-' || r.round, '100 m', 'F', r.round,
             now() + interval '30 minutes', now() + interval '20 minutes'
      from c, (values ('series'), ('final')) r(round)`);
    sql(`insert into entries (event_id, athlete_id)
         select e.id, a.id from events e,
           (select id from athletes where gender = 'F' order by id limit 3) a
         where e.slug = '${slug}-final'`);
    await page.goto("/connexion");
    await signUp(page, player);
    sql(`with l as (
        insert into leagues (name, owner_id)
        select 'Ligue Tours ${tag}', id from auth.users where email = '${player.email}'
        returning id, owner_id
      ), m as (
        insert into league_members (league_id, user_id, role) select id, owner_id, 'owner' from l
      )
      insert into league_competitions (league_id, competition_id)
      select l.id, c.id from l, competitions c where c.slug = '${slug}'`);

    const evening = page.getByRole("region", { name: "La prochaine soirée" });
    await page.goto("/mes-pronos?puce=a-jouer");
    await expect(
      page.getByText(
        "Rien à jouer pour l'instant. 1 finale ouvre quand les tours précédents sont terminés.",
      ),
    ).toBeVisible();
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Ta prochaine action" })).toBeVisible();
    await expect(evening).toHaveCount(0);
    await expect(mainOf(page).locator(`a[href="/epreuves/${slug}-final"]`)).toHaveCount(0);

    enterResult(`${slug}-series`);
    await page.goto("/");
    await expect(evening).toContainText(name);
    await expect(evening.locator(`a[href="/epreuves/${slug}-final"]`)).toHaveCount(1);
    await page.goto("/mes-pronos?puce=a-jouer");
    await expect(evening.locator(`a[href="/epreuves/${slug}-final"]`)).toHaveCount(1);
  } finally {
    sql(`delete from leagues where name = 'Ligue Tours ${tag}'`);
    deleteCompetition(slug);
  }
});
