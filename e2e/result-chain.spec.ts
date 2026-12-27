import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin enters two results of an evening in a row, from the results page", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const names = ["Alpha", "Bravo", "Charlie"].map((n) => `${n} Soirée ${tag}`);
  for (const [n, name] of names.entries()) {
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('e2e-chain-${n}-${tag}', '${name}', 'FRA', 'F')`);
  }

  // A meeting of its own, over since yesterday: two finals last evening (20:00:07 and 20:00:08 in
  // Paris, so that no other event of the base falls between them, whatever the base holds earlier
  // that evening), locked, with their start lists and no result.
  const competitionName = `Meeting Soirée ${tag}`;
  const competition = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('chain-${tag}', '${competitionName}', current_date - 3, current_date - 1) returning id`);
  const evening = `(date_trunc('day', now() at time zone 'Europe/Paris') - interval '4 hours')
                   at time zone 'Europe/Paris'`;
  const events = [
    { slug: `chain-100-${tag}`, discipline: "100 m", at: `${evening} + interval '7 seconds'` },
    { slug: `chain-200-${tag}`, discipline: "200 m", at: `${evening} + interval '8 seconds'` },
  ].map((e) => {
    const id =
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      values ('${competition}', '${e.slug}', '${e.discipline}', 'F', ${e.at}, ${e.at}) returning id`);
    sql(`insert into entries (event_id, athlete_id)
         select '${id}', id from athletes where slug like 'e2e-chain-_-${tag}'`);
    return { ...e, id };
  });
  const [first, second] = events as [(typeof events)[0], (typeof events)[0]];

  const admin = newPlayer("chain-admin");
  await page.goto("/connexion");
  await signUp(page, admin);
  const adminId = sql(`select id from auth.users where email = '${admin.email}'`);
  sql(`update profiles set is_admin = true where id = '${adminId}'`);
  await passSecondFactor(page);

  // The evenings page (#1301) still shows the meeting once it is over, in its own block of the
  // evening, each final with its steps, and leads to the oldest evening left to enter.
  await page.goto("/admin");
  await expect(page.getByText(/^À venir \(\d+\)$/)).toBeVisible();
  await expect(page.getByText(/^Terminées \(\d+\)$/)).toBeVisible();
  const block = page.getByRole("region", { name: new RegExp(`· ${competitionName}$`) });
  await expect(block.getByText("2 à saisir")).toBeVisible();
  await expect(block.getByLabel("Résultat : manquant")).toHaveCount(2);
  await expect(block.getByLabel("Départ : fait")).toHaveCount(2);
  await expect(page.getByRole("link", { name: /^Saisir la soirée/ })).toBeVisible();
  const line = block.getByRole("link", { name: /100\sm\sfemmes/ });
  await line.click();
  await page.waitForURL(new RegExp(`/admin/${first.slug}$`));
  // #1303: where the final stands among the results left that evening (other tests may share the
  // evening, so the figures are not fixed).
  const place = page.getByText(/^Épreuve \d+ sur \d+ à saisir$/);
  await expect(place).toBeVisible();

  const card = (name: string) => page.getByRole("listitem", { name, exact: true });
  const enterPodium = async () => {
    await page.getByRole("link", { name: "Saisir la feuille de résultats" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Feuille de résultats");
    for (const [n, name] of names.entries()) {
      await card(name)
        .getByLabel("Place")
        .fill(`${n + 1}`);
    }
    // #1303: nothing is sent before the check, then « Envoyer ».
    await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
    await page
      .getByRole("dialog", { name: "Vérifie avant d'envoyer" })
      .getByRole("button", { name: "Envoyer" })
      .click();
  };

  // Once the first sheet is sent, the next final of the evening is one click away, in the order of
  // « Saisir la soirée » (#1303).
  await enterPodium();
  await page.waitForURL(new RegExp(`/admin/${first.slug}\\?enregistre=1$`));
  await expect(page.getByText(/^Résultats envoyés, \d+ joueurs? notés?\.$/)).toBeVisible();
  await page.getByRole("link", { name: /^Épreuve suivante · 200\sm\sfemmes →$/ }).click();
  await page.waitForURL(new RegExp(`/admin/${second.slug}$`));
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/200\sm/);
  await expect(place).toBeVisible();

  await enterPodium();
  await page.waitForURL(new RegExp(`/admin/${second.slug}\\?enregistre=1$`));
  expect(
    sql(`select count(distinct event_id) from results
         where event_id in ('${first.id}', '${second.id}')`),
  ).toBe("2");

  sql(`delete from competitions where id = '${competition}'`);
  sql(`delete from athletes where slug like 'e2e-chain-_-${tag}'`);
});
