import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

test("the home lists a Manager league waiting for bids and opens it in one tap; nothing without a league (#1988)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const player = newPlayer("mtodo");
  await page.goto("/connexion?next=/");
  await signUp(page, player);
  await page.waitForURL(/\/$/);
  const playerId = sql(`select id from auth.users where email = '${player.email}'`);

  // No Manager league: no league line in the « Manager » block (an open express evening of
  // another test may show its own line there, #2042).
  await expect(
    page
      .getByRole("region", { name: "Manager", exact: true })
      .getByRole("listitem")
      .filter({ hasNotText: /express/i }),
  ).toHaveCount(0);

  // The schedule is drawn when the mercato closes, which takes a rival: alone, no matchday.
  const rivalId = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-mtodo-rival-${tag}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, 'Rival ${tag}', now() from u returning id`);
  const competitions = [3, 10, 17].map((day) => {
    const id = sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('test-mtodo-${day}-${tag}', 'Meeting Todo ${day} ${tag}', current_date + ${day},
              current_date + ${day}) returning id`);
    sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
         values ('${id}', 'test-mtodo-100-${day}-${tag}', '100 m', 'F',
                 now() + interval '${day} days', now() + interval '${day} days')`);
    return id;
  });
  const league = sql(`insert into manager_leagues (name, owner_id, rules, competition_ids)
    select 'Todo ${tag}', '${playerId}', rules, array['${competitions.join("','")}']::uuid[]
    from manager_rules returning id`);
  try {
    sql(`insert into manager_members (league_id, user_id)
         values ('${league}', '${playerId}'), ('${league}', '${rivalId}')`);
    sql(`update manager_leagues set mercato_opened_at = now() - interval '1 hour'
         where id = '${league}'`);

    await page.goto("/");
    const block = page.getByRole("region", { name: "Manager", exact: true });
    await expect(block).toBeVisible();
    const line = block.getByRole("link", { name: new RegExp(`Todo ${tag}`) });
    await expect(line).toContainText("Enchères à faire");
    await line.click();
    await page.waitForURL(new RegExp(`/manager/${league}`));

    // Mercato closed and competitions ahead: the line stays, now for the lineup.
    sql(`update manager_leagues set mercato_closed_at = now() where id = '${league}'`);
    await page.goto("/");
    await expect(
      page
        .getByRole("region", { name: "Manager", exact: true })
        .getByRole("link", { name: new RegExp(`Todo ${tag}`) }),
    ).toContainText("Alignement à valider");
  } finally {
    sql(`delete from manager_leagues where id = '${league}'`, { idempotent: true });
    sql(`delete from competitions where id = any(array['${competitions.join("','")}']::uuid[])`, {
      idempotent: true,
    });
    sql(`delete from auth.users where id = '${rivalId}'`, { idempotent: true });
  }
});
