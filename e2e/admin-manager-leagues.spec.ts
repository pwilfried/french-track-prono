import { expect, test } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin finds a Manager league, removes a participant, renames it, then deletes it", async ({
  page,
}) => {
  const tag = Date.now().toString(36);
  const name = `Mercato E2E ${tag}`;
  const owner = `Patron ${tag}`;
  const member = `Recrue ${tag}`;
  sql(`with u as (
      insert into auth.users (id, email) values
        (gen_random_uuid(), 'e2e-mgr-owner-${tag}@example.test'),
        (gen_random_uuid(), 'e2e-mgr-member-${tag}@example.test')
      returning id, email
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, case when email like 'e2e-mgr-owner%' then '${owner}' else '${member}' end, now()
    from u`);
  sql(`with l as (
      insert into manager_leagues (name, owner_id, rules)
      select '${name}', id,
             '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 2, "nextHours": 24}}'
      from profiles where pseudo = '${owner}'
      returning id
    )
    insert into manager_members (league_id, user_id)
    select l.id, p.id from l, profiles p where p.pseudo in ('${owner}', '${member}')`);

  const admin = newPlayer("mgradm");
  await page.goto("/connexion?next=/admin/ligues");
  await signUp(page, admin);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  await page.goto("/admin/ligues");
  await page.getByRole("tab", { name: "🏃 Manager" }).click();
  await page.waitForURL(/jeu=manager/);
  await page.getByLabel("Chercher une ligue Manager").fill(name);
  const row = page
    .getByRole("list", { name: "Ligues Manager" })
    .getByRole("listitem")
    .filter({ hasText: name });
  await expect(row).toContainText("2 participants");
  await expect(row).toContainText("Mercato pas ouvert");
  await row.getByRole("button", { name: `Ouvrir ${name}` }).click();
  const sheet = page.getByRole("complementary", { name });
  const participants = sheet.getByRole("list", { name: "Participants" });
  await expect(participants).toContainText(member);
  await expect(participants).toContainText("Reste 100 crédits");

  await sheet.getByRole("button", { name: `Retirer ${member}` }).click();
  await page
    .getByRole("dialog", { name: `Retirer ${member} de la ligue ?` })
    .getByRole("button", { name: "Retirer" })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Participant retiré." })).toBeVisible();
  await expect(participants).not.toContainText(member);

  const renamed = `Propre E2E ${tag}`;
  await sheet.getByLabel("Nouveau nom").fill(renamed);
  await sheet.getByRole("button", { name: "Renommer…" }).click();
  await page
    .getByRole("dialog", { name: `Renommer « ${name} » en « ${renamed} » ?` })
    .getByRole("button", { name: "Renommer" })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Ligue renommée." })).toBeVisible();

  // The sheet stays open under its new name.
  await page
    .getByRole("complementary", { name: renamed })
    .getByRole("button", { name: "Supprimer…" })
    .click();
  await page
    .getByRole("dialog", { name: `Supprimer la ligue « ${renamed} » ?` })
    .getByRole("button", { name: "Supprimer" })
    .click();
  await expect(page.getByRole("status").filter({ hasText: "Ligue supprimée." })).toBeVisible();
  expect(sql(`select count(*) from manager_leagues where name = '${renamed}'`)).toBe("0");
  expect(
    sql(`select count(*) from admin_actions
         where action = 'moderate_league' and payload->>'game' = 'manager'
           and payload->>'league' in (select payload->>'league' from admin_actions
                                      where payload->>'renamed_to' = '${renamed}')`),
  ).toBe("3");

  sql(`delete from auth.users where email like 'e2e-mgr-%-${tag}@example.test'`);
});
