import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

/**
 * The start (06:00 in Paris) of the last competition day that is at least 3 minutes old, read once:
 * both finals, 1 and 2 minutes after it, are then always past and on the same day, even at 06:00.
 */
const readDayStart = () =>
  sql(`select (date_trunc('day', (now() at time zone 'Europe/Paris') - interval '6 hours 3 minutes')
         + interval '6 hours') at time zone 'Europe/Paris'`);

/** Two finals of the same competition day, in the past: the first settled, the last locked. */
function evening(tag: string, competition: string) {
  const dayStart = `'${readDayStart()}'::timestamptz`;
  const c = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('${competition}', 'Test photo ${tag}', current_date, current_date + 1) returning id`);
  const first =
    sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
    values ('${c}', '${competition}-800m', '800 m', 'F', ${dayStart} + interval '1 minute', ${dayStart} + interval '1 minute', 'final')
    returning id`);
  // Open while the podiums go in: the lock moves back once they are there.
  const last =
    sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
    values ('${c}', '${competition}-1500m', '1500 m', 'F', now() + interval '1 day', now() + interval '1 day', 'final')
    returning id`);
  return { c, first, last, dayStart };
}

async function setUp(page: import("@playwright/test").Page, tag: string, lastIsOpen: boolean) {
  const competition = `e2e-photo-${tag}`;
  const { c, first, last, dayStart } = evening(tag, competition);
  const ids = ["Alpha", "Bravo", "Charlie"].map((name, n) =>
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('e2e-photo-${n}-${tag}', '${name} Photo ${tag}', 'FRA', 'F') returning id`),
  );
  sql(`insert into entries (event_id, athlete_id)
       select '${last}', id from athletes where slug like 'e2e-photo-_-${tag}'`);
  const owner = newPlayer("photo-owner");
  await page.goto("/profil");
  await signUp(page, owner);
  await page.waitForURL(/\/profil$/);
  const ownerId = sql(`select id from profiles where pseudo = '${owner.pseudo}'`);
  const friendId = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-photo-${tag}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at) select id, 'Ami ${tag}', now() from u
    returning id`);
  const league = sql(`with l as (
      insert into leagues (name, owner_id) values ('Ligue photo ${tag}', '${ownerId}') returning id
    ), m as (
      insert into league_members (league_id, user_id, role, joined_at)
      select l.id, u.id, (case when u.id = '${ownerId}' then 'owner' else 'member' end)::league_role,
        now() - interval '2 days'
      from l, unnest(array['${ownerId}', '${friendId}']::uuid[]) as u(id)
    ), lc as (
      insert into league_competitions (league_id, competition_id) select l.id, '${c}' from l
    )
    select id from l`);
  sql(`insert into predictions (user_id, event_id, p1, p2, p3) values
       ('${friendId}', '${last}', '${ids[0]}', '${ids[1]}', '${ids[2]}'),
       ('${ownerId}', '${last}', '${ids[1]}', '${ids[0]}', '${ids[2]}')`);
  sql(`insert into league_predictions (league_id, user_id, event_id) values
       ('${league}', '${friendId}', '${last}'), ('${league}', '${ownerId}', '${last}'),
       ('${league}', '${friendId}', '${first}'), ('${league}', '${ownerId}', '${first}')`);
  if (!lastIsOpen) {
    sql(`update events set starts_at = ${dayStart} + interval '2 minutes',
         lock_at = ${dayStart} + interval '2 minutes' where id = '${last}'`);
  }
  // The first final is settled: the friend leads the evening by 2 points.
  sql(`insert into entries (event_id, athlete_id) select '${first}', id from athletes
       where slug = 'e2e-photo-0-${tag}'`);
  sql(`insert into results (event_id, athlete_id, rank) select '${first}', id, 1 from athletes
       where slug = 'e2e-photo-0-${tag}'`);
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
       values ('${friendId}', '${c}', '${first}', 'prediction', 9, 'prediction', '{"reasons":[]}'),
              ('${ownerId}', '${c}', '${first}', 'prediction', 7, 'prediction', '{"reasons":[]}')`);
  return { competition, slug: `${competition}-1500m` };
}

function clean(tag: string, competition: string) {
  sql(`delete from auth.users where email = 'e2e-photo-${tag}@example.test'`);
  sql(`delete from competitions where slug = '${competition}'`);
  sql(`delete from athletes where slug like 'e2e-photo-_-${tag}'`);
}

test("after the lock of the last final, a player sees the gap to the one ahead and a sentence", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const { competition, slug } = await setUp(page, tag, false);
  try {
    await page.goto(`/epreuves/${slug}`);
    const block = page.getByRole("region", { name: "Il me faut quoi pour gagner ?" });
    await expect(block).toBeVisible();
    // Compared with the friend, 2 points ahead, on the points of the evening.
    await expect(block.getByRole("heading", { name: /2 points derrière/i })).toBeVisible();
    await expect(block.getByText("Points de ce soir dans la ligue, jokers compris.")).toBeVisible();
    await expect(block.getByRole("table")).toContainText(`Bravo Photo ${tag}`);
  } finally {
    clean(tag, competition);
  }
});

test("before the lock of the last final, nothing of the others' podiums is shown", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const { competition, slug } = await setUp(page, tag, true);
  try {
    await page.goto(`/epreuves/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Il me faut quoi pour gagner ?")).toHaveCount(0);
  } finally {
    clean(tag, competition);
  }
});
