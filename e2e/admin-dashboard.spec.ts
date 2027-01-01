import { expect, mainOf, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

test("the dashboard lists the locks of the next 48 hours with what each event still needs", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-dash-${tag}`;
  const name = `Dash ${tag}`;
  // A competition of its own, dated far ahead so it never becomes the current one, whatever its
  // events: a final locking in 2 hours without a start list, and one locking tomorrow with its
  // start list but no odds. The dashboard reads locks, not competition dates.
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', '${name}', current_date + 300, current_date + 302) returning id
    ), soon as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${slug}-soon', '100 m', 'F', now() + interval '2 hours', now() + interval '2 hours'
      from c returning id
    ), later as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${slug}-later', '200 m', 'F', now() + interval '30 hours',
             now() + interval '30 hours'
      from c returning id
    )
    insert into entries (event_id, athlete_id)
    select later.id, a.id from later, (select id from athletes where gender = 'F' order by name limit 3) a`);
  const player = newPlayer("dash");
  await page.goto("/epreuves/f-100m");
  await mainOf(page).getByRole("link", { name: "Se connecter", exact: true }).click();
  await signUp(page, player);
  await page.waitForURL(/\/epreuves\/f-100m$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);

  await page.goto("/admin/tableau-de-bord");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Salut ${player.pseudo}`);
  await expect(page.getByRole("link", { name: "+ Compétition" })).toHaveAttribute(
    "href",
    "/admin/competitions/nouvelle",
  );

  // No device gets the admin's alerts (#2301): the dashboard says so until one does.
  const turnOn = page.getByRole("link", { name: "Activer les notifications" });
  await expect(page.getByText("Aucun de tes appareils ne reçoit les notifications")).toBeVisible();
  await expect(turnOn).toHaveAttribute("href", "/profil/reglages");
  sql(`insert into push_subscriptions (endpoint, user_id, p256dh, auth)
       select 'https://push.example.test/${slug}', id, 'k', 'a' from auth.users
       where email = '${player.email}'`);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Salut ${player.pseudo}`);
  await expect(turnOn).toHaveCount(0);
  sql(`delete from push_subscriptions where endpoint = 'https://push.example.test/${slug}'`);

  const next48h = page.getByRole("region", { name: "Prochaines 48 h" });
  const ours = next48h.getByRole("listitem").filter({ hasText: name });
  const soon = ours.filter({ hasText: "100 m" });
  const later = ours.filter({ hasText: "200 m" });
  // The final locking in 2 hours is urgent and needs its start list first.
  await expect(soon).toContainText(/verrou dans (1 h|\d+ min)/);
  await expect(soon.getByLabel("Départ : manquant")).toBeVisible();
  await expect(soon.getByRole("link", { name: "Préparer l'épreuve" })).toHaveAttribute(
    "href",
    `/admin/${slug}-soon/depart`,
  );
  // Tomorrow's final has its start list and waits for its odds.
  await expect(later.getByLabel("Départ : prêt")).toBeVisible();
  await expect(later.getByRole("link", { name: "Poser les cotes" })).toHaveAttribute(
    "href",
    `/admin/${slug}-later/cotes`,
  );

  // One to-do list for every competition, each line leading to the page that settles it.
  const todo = page.getByRole("region", { name: /À faire/ });
  await expect(todo.getByRole("link", { name: /sans cotes avant le verrou/ })).toBeVisible();

  // The app health (#1294): the production errors, one line per scheduled job, the notifications,
  // each with its state. Only read: the states depend on the runs of the database.
  const health = page.getByRole("region", { name: "Santé de l'app" });
  for (const label of ["Erreurs (24 h)", "Trophées", "Tours du Manager", "Notifications"]) {
    const line = health
      .getByRole("listitem")
      .filter({ has: page.getByText(label, { exact: true }) });
    await expect(line).toContainText(/OK|À voir|En échec|Sentry/);
  }

  deleteCompetition(slug);
});
