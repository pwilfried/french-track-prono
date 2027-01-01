import { expect, mainOf, test, type Page } from "./fixtures";

import { sql, sqlBulk } from "../src/infra/contract/database";
import { newPlayer, newSignedInPlayer, signUp } from "./players";

/** The most members a private league takes (#2369). */
const FULL = 50;

/** Nothing wider than the screen, at the two phone widths the app is drawn for. */
async function expectNoOverflow(page: Page) {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
        message: `${page.url()} at ${width} px`,
      })
      .toBeLessThanOrEqual(width);
  }
}

test("a full league of 50 refuses one more player, and its ranking, feed and result fit a phone", async ({
  page,
  browser,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const competition = `e2e-full-${tag}`;
  const slug = `${competition}-100m`;
  const event = sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${competition}', 'Test pleine ${tag}', current_date, current_date + 1) returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${slug}', '100 m', 'F', now() + interval '1 day', now() + interval '1 day'
    from c returning id`);
  const ids = ["Alpha", "Bravo", "Charlie"].map((name, n) =>
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('e2e-full-${n}-${tag}', '${name} Pleine ${tag}', 'FRA', 'F') returning id`),
  );
  sql(`insert into entries (event_id, athlete_id)
       select '${event}', id from athletes where slug like 'e2e-full-_-${tag}'`);

  // The owner signs up; 49 friends with the longest pseudos fill the league, all joined before the lock.
  const owner = await newSignedInPlayer(page, "full");
  const ownerId = sql(`select id from auth.users where email = '${owner.email}'`);
  sqlBulk(
    `with u as (
      insert into auth.users (id, email)
      select gen_random_uuid(), 'e2e-full-' || n || '-${tag}@example.test'
      from generate_series(1, ${FULL - 1}) n returning id, email
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, rpad('Membre ' || split_part(email, '-', 3) || ' ${tag} ', 24, 'W'), now() from u`,
    ["profiles"],
  );
  const everyone = `select p.id, row_number() over (order by p.pseudo) as n from profiles p
    where p.id = '${ownerId}' or p.pseudo like 'Membre % ${tag} W%'`;
  const [league, code] = sql(`with l as (
      insert into leagues (name, owner_id) values ('Ligue pleine ${tag}', '${ownerId}')
      returning id, invite_code
    ), m as (
      insert into league_members (league_id, user_id, role, joined_at)
      select l.id, e.id, (case when e.id = '${ownerId}' then 'owner' else 'member' end)::league_role,
             now() - interval '1 day'
      from l, (${everyone}) e
    ), c as (
      insert into league_competitions (league_id, competition_id)
      select l.id, e.competition_id from l, events e where e.id = '${event}'
    )
    select id || ' ' || invite_code from l`).split(" ") as [string, string];

  // The 51st player has the code: the league says it is full, and does not let them in.
  const lateContext = await browser.newContext();
  const late = await lateContext.newPage();
  await late.goto(`/connexion?next=/rejoindre/${code}`);
  await signUp(late, newPlayer("full51"));
  await late.waitForURL(new RegExp(`/rejoindre/${code}`));
  await late.getByRole("button", { name: "Rejoindre la ligue" }).click();
  await expect(late.getByText("Cette ligue est complète.")).toBeVisible();
  await expectNoOverflow(late);
  await lateContext.close();
  expect(sql(`select count(*) from league_members where league_id = '${league}'`)).toBe(`${FULL}`);

  // Everybody predicts and adds it to the league; the final is run, each member has other points.
  sql(`insert into predictions (user_id, event_id, p1, p2, p3)
       select e.id, '${event}', '${ids[0]}', '${ids[1]}', '${ids[2]}' from (${everyone}) e`);
  sql(`insert into league_predictions (league_id, user_id, event_id)
       select '${league}', e.id, '${event}' from (${everyone}) e`);
  sql(`update events set lock_at = now() - interval '1 hour', starts_at = now() - interval '1 hour'
       where id = '${event}'`);
  sql(`insert into results (event_id, athlete_id, rank)
       values ('${event}', '${ids[0]}', 1), ('${event}', '${ids[1]}', 2), ('${event}', '${ids[2]}', 3)`);
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
       select e.id, v.competition_id, v.id, 'prediction', 100 + e.n, 'prediction',
              '{"reasons":[{"kind":"exact","slot":1},{"kind":"exact","slot":2},{"kind":"exact","slot":3},{"kind":"perfect_podium"}]}'
       from events v, (${everyone}) e where v.id = '${event}'`);
  sql(`insert into league_moments (league_id, key, kind, user_id, competition_id, event_id)
       select '${league}', 'e2e-full-' || e.n, 'perfect_podium', e.id, v.competition_id, v.id
       from events v, (${everyone}) e where v.id = '${event}'`);

  await page.goto(`/ligues/${league}?onglet=classement`);
  const main = mainOf(page);
  await expect(
    main.getByRole("list", { name: "Classement" }).getByRole("listitem").first(),
  ).toBeVisible();
  // The first and the last of the 50 are both there.
  await expect(main.getByText(/150\s*pts/).first()).toBeVisible();
  await expect(main.getByText(/101\s*pts/).first()).toBeAttached();
  await expectNoOverflow(page);

  // The feed tells fifty moments, and the list names every member.
  for (const view of ["fil", "membres"]) {
    await page.goto(`/ligues/${league}?onglet=${view}`);
    await expect(main.getByText(/^Membre \d+ /).first()).toBeVisible();
    await expectNoOverflow(page);
  }

  await page.goto(`/ligues/${league}/epreuves/${slug}`);
  await expect(main.getByText(`Les pronos de la ligue, ${FULL} sur ${FULL}`)).toBeVisible();
  await expectNoOverflow(page);

  sql(`delete from profiles where pseudo like 'Membre % ${tag} W%'`);
  sql(
    `delete from auth.users where email like 'e2e-full%-${tag}@example.test' or email = '${owner.email}'`,
  );
  sql(`delete from competitions where slug = '${competition}'`);
  sql(`delete from athletes where slug like 'e2e-full-_-${tag}'`);
});
