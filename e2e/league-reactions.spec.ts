import { expect, test, type Page } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { leaveOpenDuringRelease } from "./old-page";
import { newPlayer, signUp } from "./players";

/** A league with the player and a friend, and one moment about the friend (#672). */
async function leagueWithMoment(page: Page, tag: string) {
  const player = newPlayer("react");
  await page.goto("/connexion");
  await signUp(page, player);
  const playerId = sql(`select id from auth.users where email = '${player.email}'`);
  const friendId = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-react-friend-${tag}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, 'Ami Réac ${tag}', now() from u returning id`);
  const league = sql(`with l as (
      insert into leagues (name, owner_id) values ('Ligue Réac ${tag}', '${playerId}') returning id
    ), m as (
      insert into league_members (league_id, user_id, role)
      select id, '${playerId}'::uuid, 'owner'::league_role from l
      union all
      select id, '${friendId}'::uuid, 'member'::league_role from l
    ), moment as (
      insert into league_moments (league_id, key, kind, user_id)
      select id, 'new_leader:e2e-${tag}:${friendId}', 'new_leader', '${friendId}' from l
    )
    select id from l`);
  const cleanUp = () => {
    sql(`delete from leagues where id = '${league}'`);
    sql(`delete from auth.users where id = '${friendId}'`);
  };
  return {
    player,
    playerId,
    friendId,
    league,
    momentKey: `new_leader:e2e-${tag}:${friendId}`,
    cleanUp,
  };
}

test("a member reacts to a moment, sees the count, and sends « Bien joué ! » under it", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const { player, league, cleanUp } = await leagueWithMoment(page, tag);

  await page.goto(`/ligues/${league}?onglet=fil`);
  const moment = page.getByRole("article").filter({ hasText: "Nouveau leader" });
  await expect(moment).toContainText(`Ami Réac ${tag} prend la tête de la ligue.`);

  // « Record »: the counter shows 1, mine; tapping it again removes it.
  const record = moment
    .getByRole("group", { name: "Réagir à ce moment" })
    .getByRole("button", { name: /^Record, / });
  await expect(record).toHaveAccessibleName("Record, 0");
  await record.click();
  await expect(record).toHaveAttribute("aria-pressed", "true");
  await expect(record).toHaveAccessibleName("Record, 1");
  await expect(record).toContainText("1");
  await record.click();
  await expect(record).toHaveAttribute("aria-pressed", "false");
  await expect(record).toHaveAccessibleName("Record, 0");

  // « Message » opens the preset messages; « Bien joué ! » shows under the moment with my pseudo.
  await moment.getByRole("button", { name: "Envoyer un message sous ce moment" }).click();
  await page
    .getByRole("dialog", { name: "Envoyer un message" })
    .getByRole("button", { name: "Bien joué !" })
    .click();
  await expect(moment.getByRole("status")).toContainText("Message envoyé.");
  await expect(moment.getByRole("list", { name: "Messages" })).toContainText(
    `${player.pseudo} : Bien joué !`,
  );

  cleanUp();
});

test("a reaction from a page left open during a release asks to load the new version", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const { league, cleanUp } = await leagueWithMoment(page, tag);
  try {
    await page.goto(`/ligues/${league}?onglet=fil`);
    await leaveOpenDuringRelease(page);
    const record = page
      .getByRole("article")
      .filter({ hasText: "Nouveau leader" })
      .getByRole("group", { name: "Réagir à ce moment" })
      .getByRole("button", { name: /^Record, / });
    await record.click();

    // The feed handles its own errors: the message then opens over the page (#2652).
    const sheet = page.getByRole("dialog", { name: "Une nouvelle version est en ligne" });
    await expect(sheet).toContainText("Ta dernière action n'a pas été enregistrée.");
    await page.unrouteAll();
    const loaded = page.waitForRequest((r) => r.isNavigationRequest());
    await sheet.getByRole("button", { name: "Recharger la page" }).click();
    await loaded;
    await expect(record).toHaveAccessibleName("Record, 0");
    await expect(sheet).toHaveCount(0);
  } finally {
    cleanUp();
  }
});

test("a member reports a message, the admin hides it and warns its author, it disappears from the feed", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const { playerId, friendId, league, momentKey, cleanUp } = await leagueWithMoment(page, tag);
  // The friend wrote « Revanche ? » under the moment.
  sql(`insert into moment_reactions (league_id, moment_key, user_id, kind, code)
       values ('${league}', '${momentKey}', '${friendId}', 'message', 'rematch')`);

  await page.goto(`/ligues/${league}?onglet=fil`);
  const messages = page.getByRole("list", { name: "Messages" });
  await expect(messages).toContainText(`Ami Réac ${tag} : Revanche ?`);
  await messages.getByRole("button", { name: `Signaler le message de Ami Réac ${tag}` }).click();
  await expect(messages).toContainText("Signalé");

  // The admin finds it in the queue of the reports (#1925), hides it and warns its author in one
  // tap, undoes it, then does it again.
  sql(`update profiles set is_admin = true where id = '${playerId}'`);
  await passSecondFactor(page);
  await page.goto("/admin/joueurs");
  await page.getByRole("link", { name: /Signalements à traiter/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Signalements" })).toBeVisible();
  // Only what waits on the friend: other reports may wait.
  await page.goto(`/admin/signalements?joueur=${friendId}`);
  const report = page.getByRole("region", { name: "Message signalé par 1 joueur" });
  await expect(report).toContainText("« Revanche ? »");
  await expect(report).toContainText(`Fil de la ligue « Ligue Réac ${tag} »`);
  await expect(report).toContainText("Jamais sanctionné.");
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "0 sur 1");
  await report.getByRole("button", { name: "Masquer et avertir" }).click();
  const done = page
    .getByRole("status")
    .filter({ hasText: `Message masqué, Ami Réac ${tag} averti.` });
  await expect(done).toBeVisible();
  await expect(page.getByRole("heading", { name: "Plus rien à traiter" })).toBeVisible();
  const warnings = () => sql(`select count(*) from player_sanctions where user_id = '${friendId}'`);
  expect(warnings()).toBe("1");
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Action annulée" })).toBeVisible();
  expect(warnings()).toBe("0");
  await report.getByRole("button", { name: "Masquer et avertir" }).click();
  await expect(done).toBeVisible();
  // The Historique keeps the reason.
  await page.goto("/admin/historique");
  await expect(
    page
      .getByRole("list", { name: "Actions" })
      .getByRole("listitem")
      .filter({ hasText: "motif : Message déplacé dans un fil" })
      .first(),
  ).toContainText("message du fil de visible à masqué");
  sql(`update profiles set is_admin = false where id = '${playerId}'`);

  // Gone from the feed.
  await page.goto(`/ligues/${league}?onglet=fil`);
  await expect(page.getByRole("article").filter({ hasText: "Nouveau leader" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Messages" })).toHaveCount(0);

  cleanUp();
});
