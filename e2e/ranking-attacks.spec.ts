import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { joinLeagueFor, newPlayer, signUp } from "./players";

// Break-check of v0.44 (#1505): the ranking's views and league are read from the URL. A player
// or a visitor who types the id of a private league they are not in never sees it.

/** Another player's private league, with its owner as sole member (SQL); returns its id. */
function secretLeague(tag: string) {
  const owner = newPlayer("secret");
  const id = sql(`with u as (
      insert into auth.users (id, email) values (gen_random_uuid(), '${owner.email}') returning id
    ), p as (
      insert into profiles (id, pseudo, age_confirmed_at) select id, '${owner.pseudo}', now()
      from u returning id
    ), l as (
      insert into leagues (name, owner_id) select 'Ligue secrète ${tag}', id from p
      returning id, owner_id
    ), m as (
      insert into league_members (league_id, user_id, role) select id, owner_id, 'owner' from l
    )
    select id from l`);
  return { id, owner };
}

test("a private league typed in the ranking's URL by a stranger stays hidden", async ({ page }) => {
  const tag = `e2e-break-${Date.now() % 1000000}`;
  const secret = secretLeague(tag);
  const player = newPlayer("break");
  try {
    // A visitor: « Général » alone, whatever the URL asks.
    for (const vue of ["ligue", "soir"]) {
      await page.goto(`/classement?vue=${vue}&ligue=${secret.id}`);
      await expect(page.getByRole("heading", { level: 1, name: "Classement" })).toBeVisible();
      await expect(page.getByRole("tablist", { name: "Vue du classement" })).toHaveCount(0);
      await expect(page.getByText(`Ligue secrète ${tag}`)).toHaveCount(0);
    }

    // A player with a league of their own: the URL falls back on it.
    await page.goto("/connexion?next=/classement");
    await signUp(page, player);
    joinLeagueFor(player.email, `${tag}-none`);
    for (const vue of ["ligue", "soir"]) {
      await page.goto(`/classement?vue=${vue}&ligue=${secret.id}`);
      await expect(page.getByRole("tablist", { name: "Vue du classement" })).toBeVisible();
      await expect(page.getByText(/Ligue E2E/).first()).toBeVisible();
      await expect(page.getByText(`Ligue secrète ${tag}`)).toHaveCount(0);
      await expect(page.getByText(secret.owner.pseudo)).toHaveCount(0);
    }
  } finally {
    sql(`delete from leagues where id = '${secret.id}'`);
    sql(`delete from auth.users where email in ('${secret.owner.email}', '${player.email}')`);
  }
});
