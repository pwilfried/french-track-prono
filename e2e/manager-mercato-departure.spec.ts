import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

test("a participant who deletes their account during the mercato leaves an empty team, and the season starts (#2955)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const player = newPlayer("mleft");
  await page.goto("/connexion");
  await signUp(page, player);
  const playerId = sql(`select id from auth.users where email = '${player.email}'`);
  const rivals = [1, 2, 3].map((n) =>
    sql(`with u as (
        insert into auth.users (id, email)
        values (gen_random_uuid(), 'e2e-mleft-${n}-${tag}@example.test') returning id
      )
      insert into profiles (id, pseudo, age_confirmed_at)
      select id, 'Partante ${n} ${tag}', now() from u returning id`),
  );
  const competitions = [1, 2, 3].map((n) =>
    sql(`insert into competitions (slug, name, starts_on, ends_on)
         values ('mleft-${n}-${tag}', 'Meeting Parti ${n} ${tag}', current_date + ${20 + n},
                 current_date + ${20 + n}) returning id`),
  );
  const league = sql(`insert into manager_leagues (name, owner_id, rules, competition_ids,
                                                   season_legs, mercato_opened_at)
    select 'Mercato parti ${tag}', '${playerId}', rules,
           array['${competitions.join("','")}']::uuid[], 1, now() - interval '1 hour'
    from manager_rules returning id`);
  sql(`insert into manager_members (league_id, user_id)
       select '${league}', unnest(array['${[playerId, ...rivals].join("','")}']::uuid[])`);

  try {
    sql(`select private.delete_account('${rivals[0]}')`);

    // The league says what happens, in the status of the mercato and among the participants.
    await page.goto(`/manager/${league}`);
    await expect(
      page.getByRole("status").filter({ hasText: "Un joueur est parti." }),
    ).toContainText("la saison se joue quand même");
    const participants = page.getByRole("list", { name: "Participants" });
    await expect(participants.getByRole("listitem")).toHaveCount(4);
    await expect(
      participants.getByRole("listitem").filter({ hasText: "Joueur parti" }),
    ).toContainText("Équipe vide");

    // Closing the mercato draws the season with the empty team: 4 teams, 3 matchdays.
    sql(`update manager_leagues set mercato_closed_at = now() where id = '${league}'`);
    await page.goto(`/manager/${league}/classement`);
    const rows = page.getByRole("table", { name: "Classement du championnat" }).getByRole("row");
    await expect(rows).toHaveCount(5);
    await expect(rows.filter({ hasText: "Joueur parti" })).toHaveCount(1);
    await page.goto(`/manager/${league}`);
    await expect(page.getByText(/Saison, journée 1 sur 3/)).toBeVisible();
  } finally {
    sql(`delete from manager_leagues where id = '${league}'`);
    sql(`delete from competitions where id in ('${competitions.join("','")}')`);
  }
});
