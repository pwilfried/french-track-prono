import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

test("a player without a league reads the new n° 1 of the game in « Ma communauté »", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const tag = `${Date.now() % 1000000}`;
  const competition = `e2e-gm-${tag}`;
  // A competition of its own, alone in a season thirty years ahead: its two evenings are the only
  // ones of that season, and the latest of the game. Its finals lock now, before they start.
  const day = "(current_date + interval '30 years')::date";
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${competition}', 'Meeting moments ${tag}', ${day}, ${day} + 1)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
    select id, '${competition}-' || n, '100 m', 'F',
           (${day} + n - 1) + time '18:00', now() + interval '1 day', 'final'
    from c, generate_series(1, 2) as n`);
  const event = (n: number) => sql(`select id from events where slug = '${competition}-${n}'`);
  const ids = ["Alpha", "Bravo", "Charlie"].map((name, n) =>
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('e2e-gm-${n}-${tag}', '${name} Moments ${tag}', 'FRA', 'F') returning id`),
  );
  sql(`insert into entries (event_id, athlete_id)
       select e.id, a.id from events e, athletes a
       where e.slug like '${competition}-%' and a.slug like 'e2e-gm-_-${tag}'`);

  // The reader signs up, in no league; a rival exists.
  const reader = newPlayer("gm-reader");
  await page.goto("/connexion");
  await signUp(page, reader);
  const readerId = sql(`select id from profiles where pseudo = '${reader.pseudo}'`);
  const rivalPseudo = `Rival Moments ${tag}`;
  const rivalId = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-gm-rival-${tag}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at) select id, '${rivalPseudo}', now() from u
    returning id`);

  // First evening: the rival finds the perfect podium, the reader a reversed one. Second evening:
  // the reader finds it, the rival does not play. The reader ends the second evening ahead.
  const [a, b, c] = ids;
  sql(`insert into predictions (user_id, event_id, p1, p2, p3) values
       ('${rivalId}', '${event(1)}', '${a}', '${b}', '${c}'),
       ('${readerId}', '${event(1)}', '${c}', '${b}', '${a}'),
       ('${readerId}', '${event(2)}', '${a}', '${b}', '${c}')`);
  sql(`update events set lock_at = now() - interval '1 hour' where slug like '${competition}-%'`);
  sql(`insert into results (event_id, athlete_id, rank)
       select e.id, x.id, x.rank from events e,
       (values ('${a}'::uuid, 1), ('${b}'::uuid, 2), ('${c}'::uuid, 3)) as x(id, rank)
       where e.slug like '${competition}-%'`);

  // The admin computes every point of the competition: its big moments are published.
  sql(`update profiles set is_admin = true where id = '${readerId}'`);
  await passSecondFactor(page);
  await page.goto(`/admin/competitions/${competition}?onglet=reglages`);
  await page.getByText("Recalculer tous les points").click();
  await page.getByRole("button", { name: "Oui, tout recalculer" }).click();
  await expect(page.getByText("2 finales recalculées, points Manager compris.")).toBeVisible();
  sql(`update profiles set is_admin = false where id = '${readerId}'`);

  // « Ma communauté »: the new n° 1 of the second evening on the screen, the rival just behind.
  await page.goto("/communaute");
  const game = page.getByRole("region", { name: "Dans tout le jeu" });
  await expect(game.getByText(`, Meeting moments ${tag}`)).toBeVisible();
  const screen = game.getByRole("link", { name: "Tu es n° 1" });
  await expect(screen).toBeVisible();
  await expect(screen).toContainText(`Juste devant ${rivalPseudo}`);
  await screen.click();
  await expect(page).toHaveURL(/\/classement$/);

  deleteCompetition(competition);
  sql(`delete from athletes where slug like 'e2e-gm-_-${tag}'`, { idempotent: true });
  sql(`delete from auth.users where id = '${rivalId}'`, { idempotent: true });
});
