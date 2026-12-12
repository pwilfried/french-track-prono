import { expect, test } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { joinLeagueFor, newPlayer, signUp } from "./players";

test("a league opens on « Pronos », switches tabs and picks a competition in the sheet (#1447)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-predict-${tag}`;
  const other = `e2e-predict-other-${tag}`;
  // Two competitions of its own, one open final each: the test reads only what it created.
  for (const [s, name, days] of [
    [slug, `Meeting E2E ${tag}`, 340],
    [other, `Gala E2E ${tag}`, 350],
  ] as const) {
    sql(`with c as (
        insert into competitions (slug, name, starts_on, ends_on)
        values ('${s}', '${name}', current_date + ${days}, current_date + ${days + 1})
        returning id
      )
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${s}-100m', '100 m', 'F', now() + interval '${days} days',
             now() + interval '${days} days'
      from c`);
  }
  const player = newPlayer("predict");
  try {
    await page.goto("/profil");
    await signUp(page, player);
    await page.waitForURL(/\/profil$/);
    joinLeagueFor(player.email, slug);
    const leagueId = sql(`select l.id from leagues l
      join league_competitions lc on lc.league_id = l.id
      join competitions c on c.id = lc.competition_id
      where c.slug = '${slug}'`);
    sql(`insert into league_competitions (league_id, competition_id)
      select '${leagueId}', id from competitions where slug = '${other}'`);

    // A podium is left to do: the league opens on « Pronos », « À pronostiquer » first.
    await page.goto(`/ligues/${leagueId}`);
    const tabs = page.getByRole("tablist", { name: /^Onglets de / });
    await expect(tabs.getByRole("tab", { name: /^Pronos/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("heading", { name: "À pronostiquer" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Faire mon podium" }).first()).toBeVisible();

    // The other tabs, in the URL so « Retour » comes back.
    await tabs.getByRole("tab", { name: "Classement" }).click();
    await page.waitForURL(/onglet=classement/);
    await expect(tabs.getByRole("tab", { name: "Classement" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await tabs.getByRole("tab", { name: "Jokers" }).click();
    await page.waitForURL(/onglet=jokers/);
    await page.goBack();
    await page.waitForURL(/onglet=classement/);

    // The sheet: search one competition, pick it, only its final is left to predict.
    await page.goto(`/ligues/${leagueId}?onglet=pronos`);
    await page.getByRole("button", { name: /^Compétition : / }).click();
    const sheet = page.getByRole("dialog", { name: "Choisir une compétition" });
    await expect(sheet.getByRole("link", { name: /Tout ce qui se joue maintenant/ })).toBeVisible();
    await sheet.getByRole("searchbox").fill(`Gala E2E ${tag}`);
    await expect(sheet.getByRole("link", { name: new RegExp(`Meeting E2E ${tag}`) })).toHaveCount(
      0,
    );
    await sheet.getByRole("link", { name: new RegExp(`Gala E2E ${tag}`) }).click();
    await page.waitForURL(new RegExp(`competition=${other}`));
    const card = page.getByRole("article", { name: "100 m femmes" });
    await expect(card).toHaveCount(1);
    await card.getByRole("link", { name: "Faire mon podium" }).click();
    await page.waitForURL(new RegExp(`/epreuves/${other}-100m\\?ligue=${leagueId}$`));
  } finally {
    sql(`delete from leagues where id in (select league_id from league_members lm
         join auth.users u on u.id = lm.user_id where u.email = '${player.email}')`);
    sql(`delete from competitions where slug in ('${slug}', '${other}')`);
  }
});
