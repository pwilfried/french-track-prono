import { expect, type Page } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { comingCompetition, deleteCompetition } from "./competitions";
import { skipFirstMercatoGuide } from "./first-mercato";
import { chooseSeason, createLeague, test } from "./manager-season";
import { newPlayer, signIn, signUp } from "./players";

/** A sanction of the player, as the admin gives it (the button comes with #1324). */
function sanction(email: string, kind: "warning" | "suspension", reason: string, days?: number) {
  // Two days and an hour ago: the third day is under way.
  sql(`insert into player_sanctions (user_id, kind, reason, starts_at, ends_at)
    select id, '${kind}', '${reason}', now() - interval '49 hours',
           ${days === undefined ? "null" : `now() - interval '49 hours' + interval '${days} days'`}
    from auth.users where email = '${email}'`);
}

const banner = (page: Page) =>
  page.getByRole("status").filter({ hasText: /Suspendu jusqu'au|Compte suspendu/ });

test("a player suspended while on a final is refused, told why, and welcomed back at the end", async ({
  page,
}) => {
  test.slow();
  const tag = Date.now().toString(36);
  const slug = comingCompetition(`e2e-suspended-${tag}`);
  const event = `/epreuves/${slug}-100m`;
  const player = newPlayer("suspended");
  const mine = `user_id = (select id from auth.users where email = '${player.email}')`;
  sql(`with a as (
      insert into athletes (slug, name, country_code, gender)
      select 'e2e-suspended-${tag}-' || n, 'Suspendue ' || n || ' ${tag}', 'FRA', 'F'
      from generate_series(1, 4) n returning id
    )
    insert into entries (event_id, athlete_id)
    select e.id, a.id from events e, a where e.slug = '${slug}-100m'`);
  try {
    await page.goto(`/connexion?next=${encodeURIComponent(event)}`);
    await signUp(page, player);
    await page.waitForURL(new RegExp(`${event}$`));
    const athletes = page.locator("li > button[aria-pressed]");
    for (const index of [0, 1, 2]) await athletes.nth(index).click();

    // The admin suspends the player meanwhile: the save is refused, the page says so.
    sanction(player.email, "suspension", "Propos <b>insultants</b>", 7);
    await page.getByRole("button", { name: "Enregistrer mon podium" }).click();
    await expect(page.getByRole("button", { name: "Pronos fermés pour toi" })).toBeDisabled();
    await expect(banner(page)).toContainText("Suspendu jusqu'au");
    // The page got shorter under the player: the banner comes to them.
    await expect(banner(page)).toBeInViewport();
    await expect(page.getByRole("list", { name: "Liste de départ" })).toContainText(tag);
    expect(sql(`select count(*) from predictions where ${mine}`)).toBe("0");

    // « Voir pourquoi »: the red card in place of what to play, the reason as plain text.
    await banner(page).getByRole("link", { name: "Voir pourquoi" }).click();
    await page.waitForURL((url) => url.pathname === "/");
    const card = page.getByRole("region", { name: /^Suspendu 7.jours$/ });
    await expect(card).toContainText("Propos <b>insultants</b>");
    await expect(card).toContainText(/Jusqu'au \S+ \d+(er)?.\S+ à.\d+.h/);
    await expect(card.getByRole("img", { name: "Jour 3 sur 7" })).toBeVisible();
    await expect(card.getByRole("link", { name: "Écrire à l'équipe" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Faire mon prono" })).toHaveCount(0);

    // The leagues: read, not created nor joined.
    await page.goto("/ligues/creer");
    await expect(banner(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Créer la ligue" })).toBeDisabled();
    await page.goto("/ligues/rejoindre");
    await expect(banner(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Continuer" })).toBeDisabled();

    // For good: no end, and the way to delete the account.
    sql(`update player_sanctions set ends_at = null where ${mine}`);
    await page.goto("/");
    const forGood = page.getByRole("region", { name: "Compte suspendu" });
    await expect(forGood).toContainText("Sans date de fin");
    await expect(forGood.getByRole("link", { name: "Supprimer mon compte" })).toHaveAttribute(
      "href",
      "/profil/supprimer",
    );

    // Over: told once, then the player plays again.
    sql(`update player_sanctions set ends_at = now() - interval '1 minute' where ${mine}`);
    await page.goto("/");
    const back = page.getByRole("status").filter({ hasText: "Te revoilà en piste" });
    await expect(back).toBeVisible();
    await back.getByRole("button", { name: "Fermer ce message" }).click();
    await expect(back).toHaveCount(0);
    await expect
      .poll(() => sql(`select read_at is not null from player_sanctions where ${mine}`))
      .toBe("t");
    await page.reload();
    await expect(page.getByText("Te revoilà en piste")).toHaveCount(0);
    await page.goto(event);
    await expect(banner(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Enregistrer mon podium" })).toBeVisible();
  } finally {
    sql(`delete from auth.users where email = '${player.email}'`, { idempotent: true });
    deleteCompetition(slug);
    sql(`delete from athletes where slug like 'e2e-suspended-${tag}-%'`, { idempotent: true });
  }
});

test("a warned player closes the yellow card once, for all their devices", async ({
  page,
  browser,
}) => {
  const player = newPlayer("warned");
  try {
    await page.goto("/connexion?next=/regles");
    await signUp(page, player);
    await page.waitForURL(/\/regles$/);
    sanction(player.email, "warning", "Pseudo inapproprié");
    await page.goto("/");
    const sheet = page.getByRole("dialog", { name: "Carton jaune" });
    await expect(sheet).toContainText("Pseudo inapproprié");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "J'ai compris" }).click();
    await expect(sheet).toHaveCount(0);

    const other = await (await browser.newContext()).newPage();
    await other.goto("/connexion?next=/");
    await signIn(other, player.email);
    await other.waitForURL((url) => url.pathname === "/");
    await expect(other.getByRole("heading", { level: 1 })).toContainText(player.pseudo);
    await expect(other.getByRole("dialog", { name: "Carton jaune" })).toHaveCount(0);
  } finally {
    sql(`delete from auth.users where email = '${player.email}'`, { idempotent: true });
  }
});

test("a suspended participant reads the mercato but cannot bid, even on a page already open", async ({
  page,
  season,
}) => {
  test.slow();
  const tag = Date.now().toString(36);
  const league = `Suspendus ${tag}`;
  const athlete = `Mercato Suspendu ${tag}`;
  const slug = `e2e-enchere-suspendu-${tag}`;
  const player = newPlayer("susp-bid");
  sql(`insert into athletes (slug, name, country_code, gender, manager_price)
       values ('${slug}', '${athlete}', 'FRA', 'F', 10)`);
  sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
       select id, '100 m', true from athletes where slug = '${slug}'`);
  await skipFirstMercatoGuide(page);
  try {
    await page.goto("/manager/creer");
    await signUp(page, player);
    await page.waitForURL(/\/manager\/creer$/);
    await page.getByLabel("Nom de la ligue").fill(league);
    await chooseSeason(page, season);
    await createLeague(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(league);
    const id = sql(`select id from manager_leagues where name = '${league}'`);
    sql(`update manager_leagues set mercato_opened_at = now() - interval '1 minute'
         where id = '${id}'`);
    await page.goto(`/manager/${id}/catalogue?q=${tag}`);
    const card = page.getByRole("article", { name: athlete });
    await card.getByRole("button", { name: "Enchérir" }).click();

    // Suspended with the bid sheet open: refused with the same words, then the buttons are off.
    sanction(player.email, "suspension", "Triche", 30);
    await card.getByRole("button", { name: "Valider" }).click();
    await expect(card.getByRole("alert")).toContainText("Ton compte est suspendu");
    await expect(banner(page)).toContainText("Suspendu jusqu'au");
    await expect(card.getByRole("button", { name: "Valider" })).toBeDisabled();
    await page.reload();
    await expect(card.getByRole("button", { name: "Enchérir" })).toBeDisabled();

    // The league stays readable, with the same banner; its owner still runs it.
    await page.goto(`/manager/${id}`);
    await expect(banner(page)).toBeVisible();
    expect(sql(`select count(*) from manager_bids where league_id = '${id}'`)).toBe("0");
  } finally {
    sql(`delete from manager_leagues where name = '${league}'`, { idempotent: true });
    sql(`delete from athletes where slug = '${slug}'`, { idempotent: true });
    sql(`delete from auth.users where email = '${player.email}'`, { idempotent: true });
  }
});
