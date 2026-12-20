import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("an admin prepares a final from its checklist, then its settings lock at the lock time", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-check-${tag}`;
  const event = `${slug}-m-100m`;
  // A competition with odds, an open final with three men and their season bests.
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on, odds_enabled)
      values ('${slug}', 'Check ${tag}', current_date + 60, current_date + 61, true) returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${event}', '100 m', 'M', now() + interval '60 days', now() + interval '59 days' from c
      returning id
    ), a as (
      select id, row_number() over (order by name) as n from athletes where gender = 'M' order by name limit 3
    )
    insert into entries (event_id, athlete_id, season_best)
    select e.id, a.id, (9.8 + a.n * 0.1)::text from e, a`);
  const player = newPlayer("checklist");
  await page.goto("/connexion");
  await signUp(page, player);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);

  try {
    await page.goto(`/admin/${event}`);
    await expect(page.getByRole("link", { name: "‹ Soirées" })).toHaveAttribute("href", "/admin");
    await expect(page.getByText(/^Verrou dans /)).toBeVisible();
    // #1611: next to the lock chip, how many players predicted it (nobody yet).
    await expect(page.getByText("0 pronos", { exact: true })).toBeVisible();

    // ① The start list is there; ② the odds are missing: their card is open, suggestions offered.
    const startList = page.locator("#depart");
    await expect(startList).toContainText("✓ 3 athlètes");
    const odds = page.locator("#cotes");
    await expect(odds).toContainText("! 0 sur 3");
    await expect(odds).toContainText("Tu gardes le dernier mot.");
    await odds.getByRole("button", { name: "Appliquer les suggestions" }).click();
    await expect(odds.getByLabel(/^Cote de /)).toHaveCount(3);
    await odds.getByRole("button", { name: "Enregistrer les cotes" }).click();

    // Saved on the spot: back on the checklist, the card says so.
    await expect(page).toHaveURL(new RegExp(`/admin/${event}\\?enregistre=cotes$`));
    await expect(page.locator("#cotes").getByRole("status")).toHaveText("✓ Enregistré.");
    await expect(page.locator("#cotes")).toContainText("✓ 3 sur 3");
    // ③ FrenchTrack's podium comes next; ④ the result waits for the lock.
    await expect(page.locator("#frenchtrack")).toContainText("! À poser");
    await expect(page.locator("#resultat")).toContainText("Au verrou");

    // One player predicts it: the count reads « 1 prono », before and after the lock.
    sql(`insert into predictions (user_id, event_id, p1, p2, p3)
      select u.id, e.id, a[1], a[2], a[3]
      from auth.users u, events e,
        lateral (select array_agg(athlete_id order by athlete_id) a from entries where event_id = e.id) x
      where u.email = '${player.email}' and e.slug = '${event}'`);
    await page.goto(`/admin/${event}`);
    await expect(page.getByText("1 prono", { exact: true })).toBeVisible();

    // The event locks: its settings are blocked, « Corriger une erreur » and a reason open them.
    sql(
      `update events set starts_at = now() + interval '1 hour', lock_at = now() - interval '1 minute' where slug = '${event}'`,
    );
    await page.goto(`/admin/${event}`);
    await expect(page.getByText("Verrouillée", { exact: true })).toBeVisible();
    await expect(page.getByText("1 prono", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Réglages de l'épreuve" }).click();
    const sheet = page.getByRole("dialog", { name: "Réglages de l'épreuve" });
    await expect(sheet).toContainText("Ces champs se bloquent au verrou.");
    await expect(sheet.getByLabel("Tour")).toBeDisabled();
    await expect(sheet.getByLabel("Horaire (heure de Paris)")).toBeDisabled();
    await expect(sheet.getByRole("button", { name: "Enregistrer l'épreuve" })).toBeDisabled();
    await sheet.getByLabel("Corriger une erreur").check();
    await sheet.getByLabel("Horaire (heure de Paris)").fill("2099-06-25T20:45");
    await sheet.getByLabel("Motif").fill("Horaire du programme officiel");
    await sheet.getByRole("button", { name: "Enregistrer l'épreuve" }).click();
    await expect(
      page.locator('main:not([aria-busy="true"])').getByRole("status").first(),
    ).toContainText("Enregistré");
    // The time moved, the lock stayed: the predictions did not reopen; the reason is logged.
    expect(sql(`select lock_at <= now() from events where slug = '${event}'`)).toBe("t");
    expect(
      sql(`select payload ->> 'reason' from admin_actions a join events e on e.id = a.event_id
           where e.slug = '${event}' and a.action = 'edit_competition'`),
    ).toBe("Horaire du programme officiel");
  } finally {
    sql(`delete from competitions where slug = '${slug}'`);
  }
});
