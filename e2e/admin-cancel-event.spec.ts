import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

/** A new player, made an admin, signed in with their second factor. */
async function signUpAdmin(page: Page) {
  const player = newPlayer("cancel");
  await page.goto("/connexion");
  await signUp(page, player);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);
  return player;
}

// #2302: a predicted final did not take place. The admin cancels it with a reason; the player, here
// the admin too, keeps their podium, « annulée », and gets their joker back; restoring undoes it.
test("an admin cancels a predicted final, its players read why and get their joker back, then restores it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const tag = `${Date.now() % 1000000}`;
  const competition = `e2e-cancel-${tag}`;
  const slug = `${competition}-100m`;
  const leagueName = `Ligue annulée ${tag}`;
  const player = await signUpAdmin(page);
  const userId = sql(`select id from profiles where pseudo = '${player.pseudo}'`);

  try {
    const event = sql(`with c as (
        insert into competitions (slug, name, starts_on, ends_on)
        values ('${competition}', 'Test annulation ${tag}', current_date, current_date + 1)
        returning id
      )
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
      select id, '${slug}', '100 m', 'F', now() + interval '1 day', now() + interval '1 day', 'final'
      from c returning id`);
    const [a, b, c] = ["Alpha", "Bravo", "Charlie"].map((name, n) =>
      sql(`insert into athletes (slug, name, country_code, gender)
           values ('e2e-cancel-${n}-${tag}', '${name} Annulée ${tag}', 'FRA', 'F') returning id`),
    );
    sql(`insert into entries (event_id, athlete_id)
         select '${event}', id from athletes where slug like 'e2e-cancel-_-${tag}'`);
    sql(`insert into predictions (user_id, event_id, p1, p2, p3)
         values ('${userId}', '${event}', '${a}', '${b}', '${c}')`);
    const league = sql(`with l as (
        insert into leagues (name, owner_id) values ('${leagueName}', '${userId}') returning id
      ), m as (
        insert into league_members (league_id, user_id, role, joined_at)
        select l.id, '${userId}', 'owner', now() - interval '60 days' from l
      ), c as (
        insert into league_competitions (league_id, competition_id)
        select l.id, e.competition_id from l, events e where e.id = '${event}'
      )
      select id from l`);
    sql(`insert into league_jokers (league_id, kind) values ('${league}', 'double')
         on conflict do nothing`);
    sql(`insert into league_joker_plays (league_id, user_id, event_id, kind)
         values ('${league}', '${userId}', '${event}', 'double')`);
    sql(`update events set lock_at = now() - interval '1 hour', starts_at = now() - interval '1 hour'
         where id = '${event}'`);

    // The sheet: postponed leads to the time of the event; cancelled needs a reason.
    await page.goto(`/admin/${slug}`);
    await page.getByRole("button", { name: "L'épreuve n'a pas eu lieu" }).click();
    const sheet = page.getByRole("dialog", { name: "Annuler l'épreuve" });
    await expect(sheet.getByRole("region", { name: "Ce qui change" })).toContainText(
      "1joueur a 0 point",
    );
    await expect(sheet.getByRole("button", { name: "Choisis un motif" })).toBeDisabled();
    await sheet.getByRole("link", { name: "Elle est reportée, changer l'heure" }).click();
    const settings = page.getByRole("dialog", { name: "Réglages de l'épreuve" });
    await expect(settings).toBeVisible();
    await settings.getByRole("button", { name: "Fermer" }).click();
    await expect(settings).toBeHidden();

    await page.getByRole("button", { name: "L'épreuve n'a pas eu lieu" }).click();
    await sheet.getByText("Autre motif").click();
    await sheet.getByLabel("Motif, lu par les joueurs").fill("Piste inondée");
    await sheet.getByRole("button", { name: "Annuler l'épreuve" }).click();
    const cancelled = page.getByRole("region", { name: "Épreuve annulée" });
    await expect(cancelled).toContainText("Piste inondée.");
    await expect(cancelled).toContainText("1 joker rendu.");
    await expect(page.getByRole("link", { name: "Saisir la feuille de résultats" })).toHaveCount(0);

    // The player: « annulée » among the scored ones, then why, the podium kept, the joker back.
    await page.goto("/mes-pronos?puce=corriges");
    const line = page.getByRole("link").filter({ hasText: "Piste inondée" });
    await expect(line).toContainText("annulée");
    await expect(line).toContainText("Joker Double rendu");
    await line.click();
    await page.waitForURL(new RegExp(`/epreuves/${slug}`));
    await expect(page.getByRole("region", { name: "Finale annulée" })).toContainText(
      "Piste inondée. Personne ne marque de points sur cette finale.",
    );
    const podium = page.getByRole("region", { name: "Ton podium" });
    await expect(podium).toContainText(`Alpha Annulée ${tag}`);
    await expect(podium).toContainText("ne compte pas");
    await expect(podium).toContainText("Ton joker Double est de retour");
    await expect(podium).toContainText(`Rejoue-le dans la ligue ${leagueName}.`);

    // The history has it, with its reason.
    await page.goto("/admin/historique");
    await expect(
      page
        .getByRole("listitem")
        .filter({ hasText: "Épreuve annulée" })
        .filter({ hasText: "motif : Piste inondée" })
        .first(),
    ).toBeVisible();

    // Restored: the result is to enter again, the podium waits for it.
    await page.goto(`/admin/${slug}`);
    await cancelled.getByRole("button", { name: "Rétablir l'épreuve" }).click();
    await expect(cancelled).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Saisir la feuille de résultats" })).toBeVisible();
    await page.goto(`/epreuves/${slug}`);
    await expect(page.getByRole("region", { name: "Finale annulée" })).toHaveCount(0);
  } finally {
    sql(`delete from leagues where name = '${leagueName}'`);
    sql(`delete from competitions where slug = '${competition}'`);
    sql(`delete from athletes where slug like 'e2e-cancel-_-${tag}'`);
  }
});

// #2383: a storm stops the evening. One reason cancels every final without a result; the final
// already scored stays as it is, and each cancelled one is restored alone.
test("an admin cancels the rest of a competition at once, then restores one of its finals", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const tag = `${Date.now() % 1000000}`;
  const competition = `e2e-rest-${tag}`;
  const name = `Test orage ${tag}`;
  await signUpAdmin(page);

  try {
    // Two finals run an hour ago, one of them with its result, and one final tomorrow.
    sql(`with c as (
        insert into competitions (slug, name, starts_on, ends_on)
        values ('${competition}', '${name}', current_date - 1, current_date + 2) returning id
      )
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
      select c.id, '${competition}-' || t.slug, t.discipline, 'F', t.at, t.at, 'final'
      from c, (values ('100m', '100 m', now() - interval '1 hour'),
                      ('200m', '200 m', now() - interval '1 hour'),
                      ('400m', '400 m', now() + interval '1 day')) as t(slug, discipline, at)`);
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('e2e-rest-${tag}', 'Alpha Orage ${tag}', 'FRA', 'F')`);
    sql(`insert into entries (event_id, athlete_id)
         select e.id, a.id from events e, athletes a
         where e.slug = '${competition}-100m' and a.slug = 'e2e-rest-${tag}'`);
    sql(`insert into results (event_id, athlete_id, rank)
         select e.id, a.id, 1 from events e, athletes a
         where e.slug = '${competition}-100m' and a.slug = 'e2e-rest-${tag}'`);
    sql(`update events set status = 'finished' where slug = '${competition}-100m'`);

    await page.goto("/admin");
    const evening = page.getByRole("region", { name: new RegExp(name) });
    await evening.getByRole("button", { name: "Annuler le reste de la compétition" }).click();
    const sheet = page.getByRole("dialog", { name: "Annuler le reste" });
    await expect(sheet).toContainText(`${name}, 3 finales`);
    const changes = sheet.getByRole("region", { name: "Ce qui change" });
    await expect(changes).toContainText("2finales annulées");
    await expect(changes).toContainText("1finale déjà corrigée ou annulée, rien ne change");
    await sheet.getByRole("button", { name: "Orage ou météo" }).click();
    await sheet.getByRole("button", { name: "Annuler les 2 finales" }).click();
    await expect(page.getByRole("status").filter({ hasText: "2 finales annulées" })).toBeVisible();
    const cancelled = () =>
      sql(`select string_agg(right(slug, 4), ',' order by slug) from events
           where slug like '${competition}-%' and cancelled_at is not null`);
    expect(cancelled()).toBe("200m,400m");

    await page.goto(`/admin/${competition}-200m`);
    const event = page.getByRole("region", { name: "Épreuve annulée" });
    await expect(event).toContainText("Orage ou météo.");
    await event.getByRole("button", { name: "Rétablir l'épreuve" }).click();
    await expect(event).toHaveCount(0);
    expect(cancelled()).toBe("400m");
  } finally {
    sql(`delete from competitions where slug = '${competition}'`);
    sql(`delete from athletes where slug = 'e2e-rest-${tag}'`);
  }
});
