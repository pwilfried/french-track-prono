import { expect } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { mainOf } from "./fixtures";
import { chooseSeason, createLeague, test } from "./manager-season";
import { newPlayer, signUp } from "./players";

test("a participant sees their team fixed for the season after the mercato, and what it misses", async ({
  page,
  season,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const league = `Équipe ${tag}`;
  const sprinter = `Sprint Équipe ${tag}`;
  const hurdler = `Haies Équipe ${tag}`;
  for (const [slug, name, discipline] of [
    [`e2e-equipe-sprint-${tag}`, sprinter, "100 m"],
    [`e2e-equipe-haies-${tag}`, hurdler, "100 m haies"],
  ] as const) {
    sql(`insert into athletes (slug, name, country_code, gender, manager_price)
         values ('${slug}', '${name}', 'FRA', 'F', 10)`);
    sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
         select id, '${discipline}', true from athletes where slug = '${slug}'`);
  }
  const owner = newPlayer("team-owner");

  // A league whose mercato closed with two athletes won, of three; no thrower was left.
  await page.goto("/manager/creer");
  await signUp(page, owner);
  await page.waitForURL(/\/manager\/creer$/);
  await page.getByLabel("Nom de la ligue").fill(league);
  await chooseSeason(page, season);
  await createLeague(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(league);
  const id = sql(`select id from manager_leagues where name = '${league}'`);
  sql(`update manager_leagues
       set rules = rules || '{"budget": 100, "minTeamSize": 3, "quotas": [
             {"family": "sprint", "min": 1, "minPerSex": 0, "maxPerSex": 2},
             {"family": "throws", "min": 1, "minPerSex": 0, "maxPerSex": 1}]}',
           mercato_opened_at = now() - interval '3 days', mercato_closed_at = now()
       where id = '${id}'`);
  sql(`insert into manager_rounds (league_id, round, ends_at) values ('${id}', 1, now())`);
  sql(`insert into manager_awards (league_id, athlete_id, user_id, amount, round)
       select '${id}', a.id, l.owner_id, p.amount, 1
       from athletes a, manager_leagues l,
            (values ('e2e-equipe-sprint-${tag}', 25), ('e2e-equipe-haies-${tag}', 15)) p(slug, amount)
       where a.slug = p.slug and l.id = '${id}'`);

  // From the « Saison » page, its screens are links (#926): to the team, and back.
  await page.reload();
  const screens = page.getByRole("navigation", { name: "Écrans de la ligue" });
  for (const name of ["Catalogue du mercato", "Mon équipe", "Mon alignement"]) {
    await expect(screens.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await screens.getByRole("link", { name: "Mon équipe", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/manager/${id}/equipe$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mon équipe");
  await page.getByRole("link", { name: "‹ French Track Manager" }).click();
  await expect(page).toHaveURL(new RegExp(`/manager/${id}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(league);
  await screens.getByRole("link", { name: "Mon équipe", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/manager/${id}/equipe$`));

  const summary = page.getByRole("region", { name: "Résumé de mon équipe" });
  await expect(summary).toContainText("Effectif2 athlètes");
  await expect(summary).toContainText("Dépensé40 cr.");
  await expect(summary).toContainText("Restant60 cr.");
  await expect(summary).toContainText("Équipe fixe pour la saison");

  // Sprint and hurdles share a group; each card shows the price paid.
  const sprint = page.getByRole("list", { name: "Sprint et haies" });
  await expect(sprint.getByRole("article")).toHaveCount(2);
  await expect(
    sprint.getByRole("article", { name: `${sprinter}, 100 m, payé 25 crédits` }),
  ).toContainText("SPR");
  await expect(
    sprint.getByRole("article", { name: `${hurdler}, 100 m haies, payé 15 crédits` }),
  ).toContainText("15 cr.");

  // « Équipe non conforme » (#1165), with what it misses, and the team plays all the same.
  const status = mainOf(page).getByRole("status");
  await expect(status.getByRole("heading", { name: "Équipe non conforme" })).toBeVisible();
  await expect(status.getByRole("paragraph")).toHaveText(
    "Ton équipe compte 2 athlètes au lieu de 3. Il te manque des lanceurs : il n'en restait plus de libre à la fin du mercato. Tu joues quand même.",
  );

  // Nothing to buy, sell or swap in v1.
  await expect(
    mainOf(page).getByRole("button", { name: /acheter|vendre|échanger|remplacer/i }),
  ).toHaveCount(0);
});
