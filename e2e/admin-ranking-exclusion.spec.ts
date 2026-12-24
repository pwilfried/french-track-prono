import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

/**
 * « Podium à vérifier » and « Exclure » (#1316): three accounts of a league post the same podiums
 * at the same minute; the admin keeps the podium then undoes it, then excludes the three from the
 * league's ranking and undoes it. Everything is created here, in today's season, and deleted.
 */
test("the admin checks a flagged podium, excludes the linked accounts, then undoes it", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-flag-${tag}`;
  const league = `Ligue signal ${tag}`;
  const pseudos = ["Signal A", "Signal B", "Signal C", "Signal Loyal"].map((p) => `${p}${tag}`);
  // A competition of today's season, its three events still open.
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Test ${slug}', current_date, current_date) returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${slug}-' || n, '100 m', 'F', now() + interval '1 day', now() + interval '1 day'
    from c, generate_series(1, 3) n`);
  sql(`with a as (
      insert into athletes (slug, name, country_code, gender)
      select '${slug}-a' || n, 'Signal ' || n, 'FRA', 'F' from generate_series(1, 3) n returning id
    )
    insert into entries (event_id, athlete_id)
    select e.id, a.id from a, events e where e.slug like '${slug}-%'`);
  // Four fake players, the first three created the same day.
  pseudos.forEach((pseudo, i) =>
    sql(`with u as (
        insert into auth.users (id, email)
        values (gen_random_uuid(), 'e2e-flag-${i}-${tag}@example.test') returning id
      )
      insert into profiles (id, pseudo, age_confirmed_at, created_at)
      select id, '${pseudo}', now(), now() - interval '${i === 3 ? 400 : 1} days' from u`),
  );
  const ids = pseudos.map((p) => sql(`select id from profiles where pseudo = '${p}'`));
  sql(`with l as (
      insert into leagues (name, owner_id) values ('${league}', '${ids[3]}') returning id
    ), m as (
      insert into league_members (league_id, user_id, role)
      select l.id, u, case when u = '${ids[3]}'::uuid then 'owner' else 'member' end::league_role
      from l, unnest(array['${ids.join("','")}']::uuid[]) u returning league_id
    )
    insert into league_competitions (league_id, competition_id)
    select distinct m.league_id, c.id from m, competitions c where c.slug = '${slug}'`);
  // The three post 1-2-3 on each event at the same minute; points 30, 20, 10, the fair one 5.
  sql(`insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
       select u, e.id, e.competition_id,
              (select id from athletes where slug = '${slug}-a1'),
              (select id from athletes where slug = '${slug}-a2'),
              (select id from athletes where slug = '${slug}-a3')
       from events e, unnest(array['${ids[0]}', '${ids[1]}', '${ids[2]}']::uuid[]) u
       where e.slug like '${slug}-%'`);
  sql(`update predictions set updated_at = date_trunc('minute', now())
       where user_id in ('${ids[0]}', '${ids[1]}', '${ids[2]}')`);
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
       select v.u, e.competition_id, e.id, 'prediction', v.p, 'prediction'
       from events e, (values ('${ids[0]}'::uuid, 30), ('${ids[1]}'::uuid, 20),
                              ('${ids[2]}'::uuid, 10), ('${ids[3]}'::uuid, 5)) v(u, p)
       where e.slug = '${slug}-1'`);
  sql(`insert into league_predictions (league_id, user_id, event_id)
       select l.id, s.user_id, s.event_id from score_events s, leagues l
       where l.name = '${league}' and s.event_id = (select id from events where slug = '${slug}-1')`);

  const admin = newPlayer("flag");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  // The card « Podium à vérifier »: keep the podium, then undo it.
  await page.goto("/admin/trophees");
  const card = page.getByRole("article").filter({ hasText: league });
  await expect(card).toContainText("à la même minute, sur 3 finales sur 3");
  await card.getByRole("button", { name: "Rien à reprocher" }).click();
  await expect(card.getByRole("status")).toHaveText(
    "Podium gardé tel quel. Noté dans l'Historique.",
  );
  await card.getByRole("button", { name: "Annuler" }).click();
  await expect(card.getByRole("button", { name: "Rien à reprocher" })).toBeVisible();

  // « Voir et exclure »: the signals, the linked accounts ticked, the podium made again.
  await card.getByRole("link", { name: "Voir et exclure" }).click();
  await expect(page.getByRole("heading", { name: "pourquoi l'app l'a signalé" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /comptes liés/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  const podium = page.getByRole("region", { name: "Podium après l'exclusion" });
  await expect(podium).toContainText(pseudos[3]!);
  await expect(podium).not.toContainText(pseudos[0]!);
  await page.getByText("Pronos copiés", { exact: true }).click();
  await page.getByRole("button", { name: "Exclure les 3 comptes et refaire le podium" }).click();
  await expect(page.getByRole("status")).toContainText("3 comptes exclus de ce classement.");
  expect(
    sql(`select count(*) from ranking_exclusions x join leagues l on l.id = x.league_id
         where l.name = '${league}' and x.reason = 'copied_predictions'`),
  ).toBe("3");

  // No confirmation before: « Annuler » gives the ranking back.
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Exclusion annulée : le classement et les trophées sont revenus à l'état d'avant.",
  );
  expect(
    sql(`select count(*) from ranking_exclusions x join leagues l on l.id = x.league_id
         where l.name = '${league}'`),
  ).toBe("0");

  sql(`delete from leagues where name = '${league}'`);
  sql(`delete from competitions where slug = '${slug}'`);
  sql(`delete from athletes where slug like '${slug}-a%'`);
  sql(`delete from auth.users where email like 'e2e-flag-%-${tag}@example.test'`);
});
