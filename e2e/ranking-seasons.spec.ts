import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { comingCompetition, deleteCompetition, enterResult } from "./competitions";
import { newPlayer, signUp, skipAnimalUnlock } from "./players";

/** « 2026-27 » for the season 2027, as the app writes it. */
const seasonName = (season: number) => `${season - 1}-${String(season % 100).padStart(2, "0")}`;

/**
 * #1963: a league with competitions in two seasons, its points in one only. It opens on that
 * season, never at 0; the picker shows the other one, which says where the points are.
 */
test("a league opens on the season of its points and its picker switches season", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  // A competition of its own over yesterday, with a result; another one far enough ahead to be in
  // a later season, whatever the date.
  const past = `e2e-seasons-past-${tag}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${past}', 'Test saisons ${tag}', current_date - 1, current_date - 1)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${past}-100m', '100 m', 'F', now() - interval '1 day', now() - interval '1 day'
    from c`);
  enterResult(`${past}-100m`);
  const coming = comingCompetition(`e2e-seasons-next-${tag}`, 400);
  const pointsSeason = Number(sql(`select season_of(current_date - 1)`));
  const laterSeason = Number(
    sql(`select season_of(ends_on) from competitions where slug = '${coming}'`),
  );

  const owner = newPlayer("seasons");
  await page.goto("/profil");
  await signUp(page, owner);
  await page.waitForURL(/\/profil$/);
  const ownerId = sql(`select id from profiles where pseudo = '${owner.pseudo}'`);
  const friendId = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-seasons-friend-${tag}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at) select id, 'Ami saisons ${tag}', now() from u
    returning id`);
  // Both joined long before the competition; the owner scored 20 points there.
  const league = sql(`with l as (
      insert into leagues (name, owner_id) values ('Ligue saisons ${tag}', '${ownerId}') returning id
    ), m as (
      insert into league_members (league_id, user_id, role, joined_at)
      select l.id, u.id, (case when u.id = '${ownerId}' then 'owner' else 'member' end)::league_role,
             now() - interval '60 days'
      from l, unnest(array['${ownerId}', '${friendId}']::uuid[]) as u(id)
    ), c as (
      insert into league_competitions (league_id, competition_id)
      select l.id, c.id from l, competitions c where c.slug in ('${past}', '${coming}')
    )
    select id from l`);
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
    select '${ownerId}', e.competition_id, e.id, 'prediction', 20, 'prediction'
    from events e where e.slug = '${past}-100m'`);
  sql(`insert into league_predictions (league_id, user_id, event_id, added_at)
    select '${league}', '${ownerId}', e.id, now() - interval '2 days'
    from events e where e.slug = '${past}-100m'`);

  try {
    // It opens on the season of its points, named, with the owner's points.
    await page.goto(`/ligues/${league}?onglet=classement`);
    const picker = page.getByRole("button", { name: `Saison ${seasonName(pointsSeason)}` });
    await expect(picker).toBeVisible();
    await expect(
      page
        .getByRole("list", { name: "Classement" })
        .getByRole("listitem")
        .filter({ hasText: owner.pseudo }),
    ).toContainText("20");

    // One tap opens the sheet; the later season has no point and says where they are.
    await picker.click();
    const sheet = page.getByRole("dialog", { name: "Saison" });
    await expect(sheet).toContainText(
      "Les points d'une saison viennent des compétitions qui s'y jouent.",
    );
    await sheet
      .getByRole("link", { name: new RegExp(`Saison ${seasonName(laterSeason)}`) })
      .click();
    await expect(page).toHaveURL(new RegExp(`saison=${laterSeason}`));
    await expect(page.getByText(`Aucun point en saison ${seasonName(laterSeason)}`)).toBeVisible();
    await expect(page.getByRole("list", { name: "Classement" })).toHaveCount(0);

    await page.getByRole("link", { name: `Voir la saison ${seasonName(pointsSeason)}` }).click();
    await expect(page).toHaveURL(new RegExp(`saison=${pointsSeason}`));
    await expect(page.getByRole("list", { name: "Classement" })).toBeVisible();

    // A made-up season in the address shows the league's own, never another league's.
    await page.goto(`/ligues/${league}?onglet=classement&saison=1999`);
    await expect(
      page.getByRole("button", { name: `Saison ${seasonName(pointsSeason)}` }),
    ).toBeVisible();
  } finally {
    sql(`delete from leagues where id = '${league}'`);
    sql(`delete from auth.users where email = 'e2e-seasons-friend-${tag}@example.test'`);
    deleteCompetition(past);
    deleteCompetition(coming);
  }
});

/** #1963: « Général » names its season and keeps the one chosen in the address. */
test("the general ranking names its season and keeps the one asked in the address", async ({
  page,
}) => {
  await page.goto("/classement?vue=general");
  const picker = page.getByText(/^Saison \d{4}-\d{2}$/).first();
  await expect(picker).toBeVisible();
  const shown = (await picker.textContent())!.replace("Saison ", "");
  const season = Number(shown.slice(0, 4)) + 1;
  await page.goto(`/classement?vue=general&saison=${season}`);
  await expect(page.getByText(`Saison ${shown}`, { exact: true }).first()).toBeVisible();
  // The scope chips keep the season chosen.
  const chips = page.getByRole("navigation", { name: "Choisir le classement" });
  await expect(chips.getByRole("link", { name: "Clubs" })).toHaveAttribute(
    "href",
    new RegExp(`saison=${season}`),
  );
});

/**
 * #1963: the total of all seasons on the profile and « Général » adds up every season, without
 * reset. Two competitions of its own in two seasons, 20 points in one, 15 in the other.
 */
test("the total of all seasons adds up the points of every season", async ({ page }) => {
  const tag = `${Date.now() % 1000000}`;
  // Yesterday, and 400 days before: always two different athletics seasons, whatever the date.
  const recent = `e2e-total-recent-${tag}`;
  const older = `e2e-total-older-${tag}`;
  for (const [slug, days] of [
    [recent, 1],
    [older, 400],
  ] as const) {
    sql(`with c as (
        insert into competitions (slug, name, starts_on, ends_on)
        values ('${slug}', 'Test cumul ${tag}', current_date - ${days}, current_date - ${days})
        returning id
      )
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${slug}-100m', '100 m', 'F', now() - interval '${days} days',
             now() - interval '${days} days'
      from c`);
    enterResult(`${slug}-100m`);
  }
  const recentSeason = Number(sql(`select season_of(current_date - 1)`));
  const olderSeason = Number(sql(`select season_of(current_date - 400)`));

  const player = newPlayer("total");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  skipAnimalUnlock(player.email);
  for (const [slug, points] of [
    [recent, 20],
    [older, 15],
  ] as const) {
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
      select u.id, e.competition_id, e.id, 'prediction', ${points}, 'prediction'
      from auth.users u, events e where u.email = '${player.email}' and e.slug = '${slug}-100m'`);
  }
  // The tile of my points on the profile card: « points » and the figure.
  const myPoints = page.getByText("points", { exact: true }).first().locator("..");

  try {
    await page.goto(`/profil?saison=${recentSeason}`);
    await expect(myPoints).toContainText(/(?<!\d)20$/);
    await page.goto(`/profil?saison=${olderSeason}`);
    await expect(myPoints).toContainText(/(?<!\d)15$/);

    // The last line of the sheet: the total of all seasons, the sum of both, kept in the address.
    await page.getByRole("button", { name: `Saison ${seasonName(olderSeason)}` }).click();
    const sheet = page.getByRole("dialog", { name: "Saison" });
    await sheet.getByRole("link", { name: /Toutes les saisons/ }).click();
    await expect(page).toHaveURL(/saison=toutes/);
    await expect(page.getByRole("button", { name: "Toutes les saisons" })).toBeVisible();
    await expect(myPoints).toContainText(/(?<!\d)35$/);

    // « Général » offers the same total, named in its line of context.
    await page.goto("/classement?vue=general&saison=toutes");
    await expect(page.getByRole("button", { name: "Toutes les saisons" })).toBeVisible();
    await expect(page.getByText(/^Tous les joueurs, toutes les saisons/)).toBeVisible();
  } finally {
    deleteCompetition(recent);
    deleteCompetition(older);
  }
});

/**
 * #1963: a player with points in an older season only. « Général » and the profile open on it;
 * the sheet gives their rank and points in each season; the newer season says where their rank is.
 */
test("a player opens on the only season of their points and sees their rank in each", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  // Yesterday, and 400 days before: always two different athletics seasons, whatever the date.
  const recent = `e2e-mine-recent-${tag}`;
  const older = `e2e-mine-older-${tag}`;
  for (const [slug, days] of [
    [recent, 1],
    [older, 400],
  ] as const) {
    sql(`with c as (
        insert into competitions (slug, name, starts_on, ends_on)
        values ('${slug}', 'Test ma saison ${tag}', current_date - ${days}, current_date - ${days})
        returning id
      )
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${slug}-100m', '100 m', 'F', now() - interval '${days} days',
             now() - interval '${days} days'
      from c`);
    enterResult(`${slug}-100m`);
  }
  const recentSeason = Number(sql(`select season_of(current_date - 1)`));
  const olderSeason = Number(sql(`select season_of(current_date - 400)`));
  const friendEmail = `e2e-mine-friend-${tag}@example.test`;

  const player = newPlayer("mine");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  // The player scored in the older season only; a friend in the recent one.
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
    select u.id, e.competition_id, e.id, 'prediction', 15, 'prediction'
    from auth.users u, events e where u.email = '${player.email}' and e.slug = '${older}-100m'`);
  const friendId = sql(`with u as (
      insert into auth.users (id, email) values (gen_random_uuid(), '${friendEmail}') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at) select id, 'Ami ma saison ${tag}', now()
    from u returning id`);
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
    select '${friendId}', e.competition_id, e.id, 'prediction', 10, 'prediction'
    from events e where e.slug = '${recent}-100m'`);

  try {
    // « Général » opens on the season of the player's points; the sheet gives their place.
    await page.goto("/classement?vue=general");
    const picker = page.getByRole("button", { name: `Saison ${seasonName(olderSeason)}` });
    await expect(picker).toBeVisible();
    await picker.click();
    const sheet = page.getByRole("dialog", { name: "Saison" });
    await expect(
      sheet.getByRole("link", { name: new RegExp(`Saison ${seasonName(olderSeason)}`) }),
    ).toContainText(/15\spts/);
    await expect(
      sheet.getByRole("link", { name: new RegExp(`Saison ${seasonName(recentSeason)}`) }),
    ).toContainText("Pas joué");

    // The recent season: the player did not play it, and is shown where their rank is.
    await page.goto(`/classement?vue=general&saison=${recentSeason}`);
    await expect(
      page.getByText(`Tu n'as pas joué la saison ${seasonName(recentSeason)}.`),
    ).toBeVisible();
    await page.getByRole("link", { name: `Voir la saison ${seasonName(olderSeason)}` }).click();
    await expect(page).toHaveURL(new RegExp(`saison=${olderSeason}`));

    // The profile opens on the same season, with the player's points.
    await page.goto("/profil");
    await expect(
      page.getByRole("button", { name: `Saison ${seasonName(olderSeason)}` }),
    ).toBeVisible();
    await expect(page.getByText("points", { exact: true }).first().locator("..")).toContainText(
      /(?<!\d)15$/,
    );
  } finally {
    sql(`delete from auth.users where email = '${friendEmail}'`);
    deleteCompetition(recent);
    deleteCompetition(older);
  }
});
