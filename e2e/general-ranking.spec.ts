import { expect, mainOf, test } from "./fixtures";

import { onPreprod, sql } from "../src/infra/contract/database";
import { enterResultToday } from "./competitions";
import { addFriendTo, countInLeagues, joinLeagueFor, newPlayer, signUp } from "./players";

test("the ranking opens on my league, and the general one adds up every competition", async ({
  page,
}) => {
  // Two competitions of their own, one event each: the scope sheet lists them (#661). Both end
  // today and one has its result: « Général » adds up today's season, whatever the date (#1225).
  const tag = `e2e-general-${Date.now() % 1000000}`;
  for (const i of [0, 1]) {
    const ago = 14 - i * 7;
    sql(`with c as (
        insert into competitions (slug, name, starts_on, ends_on)
        values ('${tag}-${i}', 'Test général ${tag} ${i}', current_date - ${ago}, current_date)
        returning id
      )
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${tag}-${i}-100m', '100 m', 'F', now() - interval '${ago} days',
             now() - interval '${ago} days' - interval '1 hour'
      from c`);
  }
  enterResultToday(`${tag}-0-100m`);
  // Cleaned up even on failure: finished competitions left behind would leak into other tests.
  let friend: string | null = null;
  try {
    const player = newPlayer("general");
    await page.goto("/connexion?next=/classement");
    await signUp(page, player);
    await page.waitForURL(/\/classement$/);

    // The tab opens on « Ligues » (#551): without a league, create or join one.
    const views = page.getByRole("tablist", { name: "Vue du classement" });
    await expect(views.getByRole("tab", { name: "Ligues" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("link", { name: "Créer une ligue" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Rejoindre avec un code" })).toBeVisible();

    // In a league counting the first competition.
    joinLeagueFor(player.email, `${tag}-0`);
    // A league counts events locked after joining: the competitions are past, so join earlier.
    sql(`update league_members set joined_at = now() - interval '60 days'
       where user_id = (select id from auth.users where email = '${player.email}')`);
    // Points in each competition, as the admin would compute them: 40 then 33.
    for (const [i, points] of [40, 33].entries()) {
      sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
      select u.id, e.competition_id, e.id, 'prediction', ${points}, 'prediction',
             jsonb_build_object('reasons', '[{"kind":"exact","slot":1}]'::jsonb)
      from auth.users u, events e
      where u.email = '${player.email}' and e.slug = '${tag}-${i}-100m'`);
    }
    // The player added their podiums to the league (#1068).
    countInLeagues(`${tag}-%`);
    await page.reload();

    // Alone in the league: an invitation to bring friends in, no ranking of one (#710).
    const invite = page.getByRole("region", { name: "Tu es seul pour l'instant" });
    await expect(invite.getByRole("button", { name: "Inviter mes amis" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Classement" })).toHaveCount(0);

    // A friend joins: the ranking shows.
    const leagueId = sql(`select l.id from leagues l join auth.users u on u.id = l.owner_id
       where u.email = '${player.email}'`);
    friend = addFriendTo(leagueId, tag);
    await page.reload();

    // « Ligues »: the league's competition only; the player on the podium, outlined, the friend
    // without points in the race below, last of the league (#1131, #2584).
    await expect(page.getByText("Ligue E2E, 2 joueurs")).toBeVisible();
    const mine = page
      .getByRole("list", { name: "Podium" })
      .getByRole("listitem")
      .filter({ hasText: player.pseudo });
    await expect(mine).toHaveAttribute("aria-current", "true");
    await expect(mine).toContainText("40");
    await expect(page.getByRole("list", { name: "Classement" })).toContainText("Lanterne rouge");
    // The line under the race (#1488): first of the league.
    await expect(page.getByText("Tu mènes la course.")).toBeVisible();

    // Another league: the selector's sheet switches to it, and it is kept for the next visit (#1385).
    const other = sql(`with u as (select id from auth.users where email = '${player.email}'),
      l as (insert into leagues (name, owner_id) select 'Une autre ligue ${tag}', id from u returning id, owner_id),
      m as (insert into league_members (league_id, user_id, role) select id, owner_id, 'owner' from l)
    select id from l`);
    await page.reload();
    const selector = page.getByRole("button", { name: /Ligue E2E.*Changer/ });
    await expect(selector).toHaveAttribute("aria-haspopup", "dialog");
    await selector.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("link", { name: /Ligue E2E/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await sheet.getByRole("link", { name: new RegExp(`Une autre ligue ${tag}`) }).click();
    await expect(page).toHaveURL(new RegExp(`ligue=${other}`));
    await expect(page.getByText(`Une autre ligue ${tag}, 1 joueur`)).toBeVisible();
    // Back on « Ligues » from another view, the league chosen is still the one shown.
    await views.getByRole("tab", { name: "Général" }).click();
    await expect(page).toHaveURL(/vue=general/);
    await views.getByRole("tab", { name: "Ligues" }).click();
    await expect(page).toHaveURL(new RegExp(`ligue=${other}`));
    await expect(page.getByText(`Une autre ligue ${tag}, 1 joueur`)).toBeVisible();

    // « Ce soir » keeps the league chosen in « Ligues », with the same selector and sheet, no row
    // of chips (#1435); choosing a league there keeps it in « Ligues » too.
    await views.getByRole("tab", { name: "Ce soir" }).click();
    await expect(page).toHaveURL(new RegExp(`vue=soir&ligue=${other}`));
    await expect(page.getByRole("navigation", { name: "Choisir le classement" })).toHaveCount(0);
    await page.getByRole("button", { name: new RegExp(`Une autre ligue ${tag}.*Changer`) }).click();
    await page
      .getByRole("dialog")
      .getByRole("link", { name: /Ligue E2E/ })
      .click();
    await expect(page).toHaveURL(new RegExp(`vue=soir&ligue=${leagueId}`));
    // The tap can land while « Ce soir » still loads (preprod is slower): tap again until it holds.
    await expect(async () => {
      await views.getByRole("tab", { name: "Ligues" }).click();
      await expect(page).toHaveURL(new RegExp(`vue=ligue&ligue=${leagueId}`), { timeout: 4_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.getByText("Ligue E2E, 2 joueurs")).toBeVisible();
    await views.getByRole("tab", { name: "Ce soir" }).click();
    await page.getByRole("button", { name: /Ligue E2E.*Changer/ }).click();
    await page
      .getByRole("dialog")
      .getByRole("link", { name: /Tous les joueurs/ })
      .click();
    await expect(page).toHaveURL(/ligue=tous/);
    // No finals tonight here: the last evening with points, or tonight's, with or without points
    // yet, when the demo set or another test runs a live competition.
    await expect(
      page
        .getByText(
          /Pas de finale ce soir|Points des finales de ce soir|Pas encore de points ce soir/,
        )
        .first(),
    ).toBeVisible();

    // « Général » shows the player's place, whatever it is, and no sheet to open.
    // The tap can land while « Ce soir » still loads (preprod is slower): tap again until it holds.
    await expect(async () => {
      await views.getByRole("tab", { name: "Général" }).click();
      await expect(page).toHaveURL(/vue=general/, { timeout: 4_000 });
    }).toPass({ timeout: 30_000 });
    // The general line can be late on pre-production (slower, another instance): read the page
    // again until it shows.
    const generalLine = page.getByText(
      /Tous les joueurs, toute la saison .*, [\d\s\u202f\u00a0]+ joueurs?/,
    );
    await expect(async () => {
      if (!(await generalLine.isVisible())) await page.reload();
      await expect(generalLine).toBeVisible({ timeout: 8_000 });
    }).toPass({ timeout: 60_000, intervals: [1_000] });
    await expect(page.getByRole("button", { name: /Changer de classement/ })).toHaveCount(0);
    // The player's points (40 + 33), never a rank: the history and the demo set rank others too.
    await expect(page.getByRole("region", { name: "Ta place" })).toContainText(/(?<!\d)73\spts/);
    await expect(page.getByRole("link", { name: /Battez FrenchTrack/ })).toBeVisible();

    // The ranking of one finished competition, chosen in the sheet of « Une compétition »,
    // counts its points only (#376, #1435): no chip per competition.
    const scope = page.getByRole("navigation", { name: "Choisir le classement" });
    await expect(scope.getByRole("link", { name: new RegExp(`Test général ${tag}`) })).toHaveCount(
      0,
    );
    await scope.getByRole("button", { name: "Une compétition" }).click();
    // The sheet lists one season, 10 lines: a search reaches the competition whatever its season.
    const competitionSheet = page.getByRole("dialog");
    await competitionSheet.getByRole("searchbox").fill(`Test général ${tag} 0`);
    await competitionSheet.getByRole("link", { name: new RegExp(`Test général ${tag} 0`) }).click();
    await expect(page).toHaveURL(new RegExp(`competition=${tag}-0(&|$)`));
    // The competitions and the score lines are kept across requests (120 s, public-cache.ts), per
    // server instance: on pre-production another instance may not know the competition yet and
    // shows the whole season. The page is read again until this one does.
    await expect(async () => {
      await page.reload();
      await expect(page.getByRole("region", { name: "Ta place" })).toContainText(/(?<!\d)40\spts/, {
        timeout: 4_000,
      });
    }).toPass({
      timeout: 60_000,
      intervals: [1_000],
    });
    await expect(
      scope.getByRole("button", { name: new RegExp(`Test général ${tag} 0`) }),
    ).toHaveAttribute("aria-current", "page");

    // Touching the pseudo shows the minimal card: club and rank, no e-mail (#342).
    sql(`update profiles set club_id = (select id from clubs where name = 'Athlé Club des Tests')
       where pseudo = '${player.pseudo}'`);
    await page.goto(`/ligues/${leagueId}?onglet=classement`);
    await page.getByRole("button", { name: `Voir la fiche de ${player.pseudo}` }).click();
    const card = page.getByRole("region", { name: `Fiche de ${player.pseudo}` });
    await expect(card).toContainText("Athlé Club des Tests");
    await expect(card).toContainText(/sur \d+ joueurs?/);
    await expect(card).not.toContainText("@");
  } finally {
    sql(`delete from competitions where slug like '${tag}-%'`, { idempotent: true });
    if (friend) sql(`delete from auth.users where email = '${friend}'`, { idempotent: true });
  }
});

test("a visitor sees the general ranking alone, and signs in to play", async ({ page }) => {
  const tag = `e2e-visitor-${Date.now() % 1000000}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test visiteur ${tag}', current_date - 1, current_date + 1)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${tag}-100m', '100 m', 'F', now() - interval '1 hour', now() - interval '2 hours'
    from c`);
  // Two players with points; the second is blocked and stays out of the visitor's ranking too.
  const [shown, blocked] = [newPlayer("seen"), newPlayer("hidden")];
  for (const [player, points] of [
    [shown, 21],
    [blocked, 30],
  ] as const) {
    sql(`with u as (
        insert into auth.users (id, email) values (gen_random_uuid(), '${player.email}') returning id
      ), p as (
        insert into profiles (id, pseudo, age_confirmed_at) select id, '${player.pseudo}', now()
        from u returning id
      )
      insert into score_events (user_id, competition_id, event_id, source, points, reason)
      select p.id, e.competition_id, e.id, 'prediction', ${points}, 'prediction'
      from p, events e where e.slug = '${tag}-100m'`);
  }
  sql(`update profiles set blocked_at = now() where pseudo = '${blocked.pseudo}'`);

  await page.goto(`/classement?vue=general&competition=${tag}`);
  await expect(page).toHaveURL(/\/classement\?/);
  // « Général » alone is no choice: no view switch (#939).
  await expect(page.getByRole("tablist", { name: "Vue du classement" })).toHaveCount(0);
  // Alone with points, the player stands on the podium (#1131).
  // The competitions and score lines are kept per server instance (public-cache.ts, 120 s): on
  // pre-production another instance may not know them yet. Read the page again until this one does.
  const ranking = page.getByRole("list", { name: "Podium" });
  await expect(async () => {
    await page.reload();
    await expect(ranking.getByText(shown.pseudo)).toBeVisible({ timeout: 4_000 });
  }).toPass({ timeout: 60_000, intervals: [1_000] });
  await expect(page.getByText(blocked.pseudo)).toHaveCount(0);
  // Read through ranking_page: the page holds no player's id, not even in its data (#1357, #1854).
  const ids = sql(`select string_agg(id::text, ' ') from profiles
    where pseudo in ('${shown.pseudo}', '${blocked.pseudo}')`).split(" ");
  expect(ids).toHaveLength(2);
  const html = await page.content();
  for (const id of ids) expect(html).not.toContain(id);

  await mainOf(page).getByRole("link", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/connexion\?next=/);

  sql(`delete from competitions where slug = '${tag}'`);
  sql(`delete from auth.users where email in ('${shown.email}', '${blocked.email}')`);
});

test("a long general ranking shows one page, my line wherever I stand, and « Voir plus »", async ({
  page,
}) => {
  // Skipped on pre-production until #2062 finds why the long ranking line never shows there
  // (owner's decision of 21 Dec. 2026); it still runs in every PR's CI.
  test.skip(onPreprod(), "#2062");
  // A competition of its own: its ranking counts only the players of this test.
  const n = Date.now() % 1000000;
  const tag = `e2e-pages-${n}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test pages ${tag}', current_date - 1, current_date + 1)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${tag}-100m', '100 m', 'F', now() - interval '1 hour', now() - interval '2 hours'
    from c`);
  // 55 fictional players with more points than me, from 99 down to 45: more than one page.
  const pseudo = (i: number) => `Pg${n}x${i}`;
  sql(`with s as (select i, gen_random_uuid() as id from generate_series(1, 55) i),
    u as (insert into auth.users (id, email) select id, '${tag}-' || i || '@example.test' from s),
    p as (insert into profiles (id, pseudo, age_confirmed_at) select id, 'Pg${n}x' || i, now() from s)
    insert into score_events (user_id, competition_id, event_id, source, points, reason)
    select s.id, e.competition_id, e.id, 'prediction', 100 - s.i, 'prediction'
    from s, events e where e.slug = '${tag}-100m'`);
  const player = newPlayer("pages");
  try {
    await page.goto("/connexion?next=/classement");
    await signUp(page, player);
    await page.waitForURL(/\/classement$/);
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
      select u.id, e.competition_id, e.id, 'prediction', 1, 'prediction'
      from auth.users u, events e where u.email = '${player.email}' and e.slug = '${tag}-100m'`);

    await page.goto(`/classement?vue=general&competition=${tag}`);
    // My line is in the list, below the first page, with my place.
    const list = page.getByRole("list", { name: "Classement" });
    const mine = list.getByRole("listitem").filter({ hasText: player.pseudo });
    // The score lines are kept per server instance (public-cache.ts, 120 s): on pre-production
    // another instance may not know my points yet. Read the page again until this one does.
    await expect(async () => {
      await page.reload();
      await expect(mine).toHaveAttribute("aria-current", "true", { timeout: 4_000 });
    }).toPass({ timeout: 60_000, intervals: [1_000] });
    await expect(page.getByRole("region", { name: "Ta place" })).toContainText(/(?<!\d)1\spt/);
    // The first page leaves the players further down for « Voir plus ».
    await expect(list.getByText(pseudo(10), { exact: true })).toBeVisible();
    await expect(page.getByText(pseudo(51), { exact: true })).toHaveCount(0);
    const pages = page.getByRole("navigation", { name: "Pages du classement" });
    await expect(pages.getByRole("link", { name: "Précédents" })).toHaveCount(0);
    await pages.getByRole("link", { name: "Voir plus" }).click();

    // The next page: the players after the first page, my line still there, no podium.
    await expect(page).toHaveURL(/page=2/);
    await expect(list.getByText(pseudo(51), { exact: true })).toBeVisible();
    await expect(page.getByText(pseudo(10), { exact: true })).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Podium" })).toHaveCount(0);
    await expect(mine).toHaveAttribute("aria-current", "true");
    await expect(pages.getByRole("link", { name: "Précédents" })).toBeVisible();
  } finally {
    sql(`delete from competitions where slug = '${tag}'`);
    sql(`delete from auth.users where email like '${tag}-%@example.test'`);
  }
});
