import { expect, type Page, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

const official = () => sql(`select id from leagues where is_official`);
/** Gives the status to this league, or to none. */
const moveTo = (league: string) => {
  sql(`update leagues set is_official = false where is_official`);
  if (league) sql(`update leagues set is_official = true where id = '${league}'`);
};

test("a player joins the Ligue FrenchTrack from my leagues and finds it among them", async ({
  page,
}) => {
  // The official league belongs to the admin account (#553): one is made when there is none yet,
  // and deleted at the end so the run leaves nothing behind (#947); in pre-production it exists.
  const made = sql(`select count(*) from leagues where is_official`) === "0";
  const tag = `${Date.now() % 1000000}`;
  sql(`with u as (
      insert into auth.users (id, email)
      select gen_random_uuid(), 'e2e-official-${tag}@example.test'
      where not exists (select 1 from leagues where is_official)
      returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at, is_admin)
    select id, 'E2E patronne ${tag}', now(), true from u`);
  sql(`select private.create_official_league()`);
  sql(`update leagues set name = 'Ligue FrenchTrack' where is_official`);
  try {
    await joinTheOfficialLeague(page);
  } finally {
    if (made) sql(`delete from leagues where is_official`);
  }
});

test("the admin moves the status of official league from one public league to another, and back", async ({
  page,
}) => {
  // Two public leagues of its own, the first one official; the one in place gets it back at the end.
  const inPlace = official();
  const tag = Date.now().toString(36);
  const [former, name] = [`Auditeurs ${tag}`, `Podcast ${tag}`];
  const owner = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-switch-${tag}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, 'Nina ${tag}', now() from u returning id`);
  const make = (league: string) => {
    const id = sql(`insert into leagues (name, owner_id, is_public)
      values ('${league}', '${owner}', true) returning id`);
    sql(`insert into league_members (league_id, user_id, role)
      values ('${id}', '${owner}', 'owner')`);
    return id;
  };
  const [formerId, id] = [make(former), make(name)];
  try {
    moveTo(formerId);
    const admin = newPlayer("switch");
    await page.goto("/connexion?next=/classement");
    await signUp(page, admin);
    await page.waitForURL(/\/classement$/);
    sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
    await passSecondFactor(page);

    // One tap, and the former league loses the status.
    await page.goto(`/admin/ligues/${id}`);
    const control = page.getByRole("switch", { name: "Ligue officielle" });
    const banner = (text: string) => page.getByRole("status").filter({ hasText: text });
    await expect(control).not.toBeChecked();
    await control.click();
    await expect(banner(`« ${former} » perd ce statut`)).toBeVisible();
    await expect(control).toBeChecked();
    expect(official()).toBe(id);

    // « Annuler » gives it back, another tap takes it again.
    await page.getByRole("button", { name: "Annuler", exact: true }).click();
    await expect(banner("Changement annulé.")).toBeVisible();
    await expect(control).not.toBeChecked();
    expect(official()).toBe(formerId);
    await control.click();
    await expect(control).toBeChecked();

    // Pinned at the top of « Découvrir », and named in the list of the back-office.
    await page.getByRole("link", { name: "Voir comme un joueur dans Découvrir" }).click();
    await expect(page.getByRole("region", { name })).toContainText("Épinglée");
    const row = page
      .getByRole("list", { name: "Ligues" })
      .getByRole("listitem")
      .filter({ hasText: name });
    await page.goto(`/admin/ligues?nom=${encodeURIComponent(name)}`);
    await expect(row).toContainText("Officielle");
  } finally {
    sql(`delete from leagues where id in ('${formerId}', '${id}')`);
    moveTo(inPlace);
    sql(`delete from auth.users where id = '${owner}'`);
  }
});

test("the player who created the official league no longer runs it, and is told why", async ({
  page,
}) => {
  const inPlace = official();
  const tag = Date.now().toString(36);
  const creator = newPlayer("off-creator");
  await page.goto("/connexion?next=/classement");
  await signUp(page, creator);
  await page.waitForURL(/\/classement$/);
  const member = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-off-member-${tag}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, 'Leo ${tag}', now() from u returning id`);
  const id = sql(`insert into leagues (name, owner_id, is_public)
    select 'Auditeurs ${tag}', id, true from profiles where pseudo = '${creator.pseudo}'
    returning id`);
  sql(`insert into league_members (league_id, user_id, role)
    select id, owner_id, 'owner'::league_role from leagues where id = '${id}'
    union all select id, '${member}', 'member' from leagues where id = '${id}'`);
  const why = page.getByText("C'est la ligue officielle : l'équipe de l'app la gère.");
  const remove = page.getByRole("button", { name: `Retirer Leo ${tag} de la ligue` });
  const handOver = page.getByRole("link", { name: "Confier la ligue à un membre" });
  try {
    moveTo(id);
    await page.goto(`/ligues/${id}?onglet=membres`);
    await expect(why).toBeVisible();
    await expect(remove).toHaveCount(0);
    await expect(handOver).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Quitter la ligue" })).toHaveCount(0);
    // The page to hand it over, by its address, leads back to the members.
    await page.goto(`/ligues/${id}/confier`);
    await page.waitForURL(/\?onglet=membres$/);

    // The status gone, the buttons are back.
    moveTo(inPlace);
    await page.reload();
    await expect(remove).toBeVisible();
    await expect(handOver).toBeVisible();
    await expect(why).toHaveCount(0);
  } finally {
    sql(`delete from leagues where id = '${id}'`);
    moveTo(inPlace);
    sql(`delete from auth.users where id = '${member}'`);
  }
});

async function joinTheOfficialLeague(page: Page): Promise<void> {
  const player = newPlayer("official");
  await page.goto("/connexion?next=/ligues");
  await signUp(page, player);
  await page.waitForURL(/\/ligues$/);
  // The official league waits in « Découvrir » (#662).
  await page.getByRole("tab", { name: "Découvrir" }).click();
  await page.waitForURL(/\/ligues\?onglet=decouvrir$/);

  const block = page.getByRole("region", { name: "Ligue FrenchTrack" });
  await expect(block).toContainText("Officielle");
  await expect(block).toContainText("Épinglée");
  await expect(block).toContainText("Ouverte à tous");
  await block
    .getByRole("button", { name: "Rejoindre la ligue officielle : Ligue FrenchTrack" })
    .click();
  await page.waitForURL(/\/ligues\/[0-9a-f-]+(\?bienvenue=1)?$/);

  // Once in, it is one of my leagues, with its badge, and the block is gone.
  await page.goto("/ligues");
  const mine = page.locator("main").getByRole("link", { name: /Ligue FrenchTrack/ });
  await expect(mine).toContainText("Officielle");
  await page.goto("/ligues?onglet=decouvrir");
  await expect(page.getByRole("region", { name: "Ligue FrenchTrack" })).toHaveCount(0);
}
