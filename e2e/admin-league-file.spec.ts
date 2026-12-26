import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin gives the league of an inactive admin to its most active member, then undoes it", async ({
  page,
}) => {
  // A league of its own: its admin gone for 52 days, Léa seen after Sam.
  const tag = Date.now().toString(36);
  const name = `Foulées ${tag}`;
  const [nina, lea, sam] = ["Nina", "Lea", "Sam"].map((who) => `${who} ${tag}`) as [
    string,
    string,
    string,
  ];
  const addMember = (pseudo: string, seen: string) =>
    sql(`with u as (
        insert into auth.users (id, email, last_sign_in_at)
        values (gen_random_uuid(), 'e2e-${pseudo.replace(" ", "-").toLowerCase()}@example.test',
                now() - interval '${seen}')
        returning id
      )
      insert into profiles (id, pseudo, age_confirmed_at, created_at)
      select id, '${pseudo}', now(), now() - interval '52 days' from u returning id`);
  const ids = [addMember(nina, "52 days"), addMember(sam, "3 days"), addMember(lea, "1 day")];
  const league = sql(`insert into leagues (name, owner_id) values ('${name}', '${ids[0]}')
    returning id`);
  sql(`insert into league_members (league_id, user_id, role)
    select '${league}', u::uuid, (case u when '${ids[0]}' then 'owner' else 'member' end)::league_role
    from unnest(array['${ids.join("','")}']) u`);
  const ownerOf = () =>
    sql(`select p.pseudo from leagues l join profiles p on p.id = l.owner_id
         where l.id = '${league}'`);

  const admin = newPlayer("heir");
  await page.goto("/connexion?next=/classement");
  await signUp(page, admin);
  await page.waitForURL(/\/classement$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  // The list finds it by itself, under « Admin inactif ».
  await page.goto("/admin/ligues");
  await page.getByRole("button", { name: /^Admin inactif/ }).click();
  await page.getByLabel("Chercher une ligue").fill(name);
  const row = page
    .getByRole("list", { name: "Ligues" })
    .getByRole("listitem")
    .filter({ hasText: name });
  await expect(row).toContainText("Admin inactif");
  await row.getByRole("link", { name: `Ouvrir ${name}` }).click();

  // The file proposes the member seen last; one tap, and the card goes.
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const card = page.getByRole("region", { name: /^Admin inactif depuis 5[123] jours$/ });
  await expect(card).toContainText(`${nina} ne vient plus depuis le`);
  const members = page.getByRole("list", { name: "Membres, par points" });
  await expect(members.getByRole("listitem").filter({ hasText: nina })).toContainText(
    /admin de la ligue, inactif depuis 5[123] j/,
  );
  await card.getByRole("button", { name: `Désigner ${lea}` }).click();
  const banner = (text: string) => page.getByRole("status").filter({ hasText: text });
  await expect(banner(`${lea} est admin de la ligue.`)).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(members.getByRole("listitem").filter({ hasText: lea })).toContainText(
    "admin de la ligue",
  );
  expect(ownerOf()).toBe(lea);

  // « Annuler » gives it back, then another member is chosen.
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(banner("Désignation annulée.")).toBeVisible();
  expect(ownerOf()).toBe(nina);
  await card.getByRole("button", { name: "Choisir un autre membre" }).click();
  await card
    .getByRole("list", { name: "Autres membres actifs" })
    .getByRole("button", { name: new RegExp(sam) })
    .click();
  await expect(banner(`${sam} est admin de la ligue.`)).toBeVisible();
  expect(ownerOf()).toBe(sam);

  // The Historique tells it; the league, no longer waiting, has left the filter.
  await page.goto("/admin/historique");
  await expect(
    page
      .getByRole("list", { name: "Actions" })
      .getByRole("listitem")
      .filter({ hasText: `admin de la ligue de ${nina} à ${sam}` }),
  ).toHaveCount(1);
  await page.goto(`/admin/ligues?filtre=idle&nom=${encodeURIComponent(name)}`);
  await expect(page.getByLabel("Chercher une ligue")).toHaveValue(name);
  await expect(row).toHaveCount(0);

  // Closed then deleted from its file, each one confirmed.
  await page.goto(`/admin/ligues/${league}`);
  const actions = page.getByRole("region", { name: "Actions" });
  await actions.getByRole("button", { name: "Clôturer la saison" }).click();
  await page
    .getByRole("dialog", { name: `Clôturer « ${name} » ?` })
    .getByRole("button", { name: "Clôturer" })
    .click();
  await expect(banner("Saison clôturée.")).toBeVisible();
  await expect(actions.getByRole("button", { name: "Rouvrir la ligue" })).toBeVisible();
  await actions.getByRole("button", { name: "Supprimer" }).click();
  await page
    .getByRole("dialog", { name: `Supprimer la ligue « ${name} » ?` })
    .getByRole("button", { name: "Supprimer" })
    .click();
  await expect(banner("Ligue supprimée.")).toBeVisible();
  expect(sql(`select count(*) from leagues where id = '${league}'`)).toBe("0");

  sql(`delete from auth.users where id in ('${ids.join("','")}')`);
});
