import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

test("a finished final shows my result, my leagues with a sheet each, and the community; an outsider never sees the league's podiums", async ({
  browser,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const competition = `e2e-final-${tag}`;
  const slug = `${competition}-100m`;
  // A final of its own, still open: the predictions go in first.
  const event = sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${competition}', 'Test finale ${tag}', current_date, current_date + 1)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
    select id, '${slug}', '100 m', 'F', now() + interval '1 day', now() + interval '1 day', 'final'
    from c returning id`);
  const ids = ["Alpha", "Bravo", "Charlie"].map((name, n) =>
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('e2e-final-${n}-${tag}', '${name} Finale ${tag}', 'FRA', 'F') returning id`),
  );
  sql(`insert into entries (event_id, athlete_id)
       select '${event}', id from athletes where slug like 'e2e-final-_-${tag}'`);

  const owner = newPlayer("final-owner");
  const outsider = newPlayer("final-out");
  const ownerPage = await (await browser.newContext()).newPage();
  const outsiderPage = await (await browser.newContext()).newPage();
  await ownerPage.goto("/profil");
  await signUp(ownerPage, owner);
  await ownerPage.waitForURL(/\/profil$/);
  await outsiderPage.goto("/profil");
  await signUp(outsiderPage, outsider);
  await outsiderPage.waitForURL(/\/profil$/);
  const ownerId = sql(`select id from profiles where pseudo = '${owner.pseudo}'`);

  // A friend predicts the perfect podium; I put two athletes at the wrong place.
  const friendPseudo = `Ami Finale ${tag}`;
  const friendId = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-final-friend-${tag}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at) select id, '${friendPseudo}', now() from u
    returning id`);
  sql(`insert into predictions (user_id, event_id, p1, p2, p3) values
       ('${friendId}', '${event}', '${ids[0]}', '${ids[1]}', '${ids[2]}'),
       ('${ownerId}', '${event}', '${ids[0]}', '${ids[2]}', '${ids[1]}')`);
  const leagueName = `Ligue finale ${tag}`;
  const league = sql(`with l as (
      insert into leagues (name, owner_id) values ('${leagueName}', '${ownerId}') returning id
    ), m as (
      insert into league_members (league_id, user_id, role, joined_at)
      select l.id, u.id, (case when u.id = '${ownerId}' then 'owner' else 'member' end)::league_role,
             now() - interval '60 days'
      from l, unnest(array['${ownerId}', '${friendId}']::uuid[]) as u(id)
    ), c as (
      insert into league_competitions (league_id, competition_id)
      select l.id, e.competition_id from l, events e where e.id = '${event}'
    )
    select id from l`);
  // Both joined long before the final locks: only what locks after joining counts in a league.
  sql(`insert into league_predictions (league_id, user_id, event_id, added_at) values
       ('${league}', '${friendId}', '${event}', now() - interval '2 days'),
       ('${league}', '${ownerId}', '${event}', now() - interval '2 days')`);

  // Before the lock nobody sees a podium of the others: e2e/reveal.spec.ts. The final is not opened
  // before its result here: the public reads of the event are kept for two minutes.

  // This competition has a scale of its own (#1309): 7 points for a right place.
  sql(`insert into scale_versions (key, value, corrects)
    select 'exact_slot', 7, id from competitions where slug = '${competition}'`);

  // The final ends: the official podium, and the points computed with their reasons.
  sql(`update events set lock_at = now() - interval '1 hour', starts_at = now() - interval '1 hour'
       where id = '${event}'`);
  sql(`insert into results (event_id, athlete_id, rank)
       values ('${event}', '${ids[0]}', 1), ('${event}', '${ids[1]}', 2), ('${event}', '${ids[2]}', 3)`);
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
    select v.user_id::uuid, e.competition_id, e.id, 'prediction', v.points, 'prediction', v.detail::jsonb
    from events e, (values
      ('${friendId}', 24, '{"reasons":[{"kind":"exact","slot":1},{"kind":"exact","slot":2},{"kind":"exact","slot":3},{"kind":"perfect_podium"}]}'),
      ('${ownerId}', 9, '{"reasons":[{"kind":"exact","slot":1},{"kind":"on_podium","slot":2},{"kind":"on_podium","slot":3}]}')
    ) as v(user_id, points, detail)
    where e.id = '${event}'`);

  // My result: my points, each pick against the result, the detail folded.
  await ownerPage.goto(`/epreuves/${slug}`);
  await expect(ownerPage.getByRole("region", { name: "Podium officiel" })).toContainText(
    `Alpha Finale ${tag}`,
  );
  const mine = ownerPage.getByRole("region", { name: "Ton résultat" });
  await expect(mine).toContainText(/\+9\spts/);
  await expect(mine).toContainText("bien placé");
  await expect(mine).toContainText("finit 3e");
  await mine.getByText(/D'où viennent tes 9\spts/).click();
  await expect(mine.getByText("1re place trouvée")).toBeVisible();
  await expect(mine.getByRole("definition").first()).toContainText("7");

  // My leagues: the league with the best prediction of it, then all the players, no sheet there.
  const leagues = ownerPage.getByRole("region", { name: "Toi dans tes ligues sur cette finale" });
  await expect(leagues).toContainText(`Meilleur prono : ${friendPseudo}`);
  await expect(leagues).toContainText("Tous les joueurs");
  await expect(leagues.getByRole("button", { name: /^Tous les joueurs/ })).toHaveCount(0);

  // The league's sheet, read when it opens: its podiums one by one, mine as « Toi ».
  await leagues.getByRole("button", { name: new RegExp(`^${leagueName} :`) }).click();
  const sheet = ownerPage.getByRole("dialog", { name: leagueName });
  await expect(sheet.getByText(friendPseudo)).toBeVisible();
  await expect(sheet.getByText("Toi", { exact: true })).toBeVisible();
  await expect(sheet).toContainText("podium parfait dans la ligue");
  await sheet.getByRole("button", { name: "Fermer" }).click();
  await expect(sheet).toBeHidden();

  // The community: aggregates only.
  const community = ownerPage.getByRole("region", { name: "Ce qu'a joué la communauté" });
  await expect(community).toContainText("pronos sur cette finale");
  await expect(community).toContainText(
    "La répartition des points s'affiche à partir de 20 pronos.",
  );

  // The player outside the league: no prediction, no line of the league, never a podium by pseudo.
  await outsiderPage.goto(`/epreuves/${slug}`);
  await expect(outsiderPage.getByText("Tu n'avais pas de prono sur cette finale.")).toBeVisible();
  await expect(outsiderPage.getByRole("button", { name: new RegExp(leagueName) })).toHaveCount(0);
  await expect(outsiderPage.getByText(friendPseudo)).toHaveCount(0);

  sql(`delete from auth.users where email = 'e2e-final-friend-${tag}@example.test'`);
  sql(`delete from competitions where slug = '${competition}'`);
  sql(`delete from athletes where slug like 'e2e-final-_-${tag}'`);
});
