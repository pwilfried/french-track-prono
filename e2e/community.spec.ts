import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("a player votes in a poll of the home, then sees the results", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const tag = `${Date.now() % 1000000}`;
  const question = `E2E Qui gagne le 100 m ? ${tag}`;
  const answers = [`Alpha ${tag}`, `Bravo ${tag}`];

  const player = newPlayer("poll");
  await page.goto("/connexion");
  await signUp(page, player);
  const playerId = sql(`select id from auth.users where email = '${player.email}'`);

  // The admin launches the poll from the back-office.
  sql(`update profiles set is_admin = true where id = '${playerId}'`);
  await passSecondFactor(page);
  await page.goto("/admin/communaute");
  await page.getByLabel(/^Question/).fill(question);
  await page.getByLabel("Réponse 1", { exact: true }).fill(answers[0]);
  await page.getByLabel("Réponse 2", { exact: true }).fill(answers[1]);
  const closes = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel("Clôture (heure de Paris)").fill(`${closes}T20:00`);
  await page.getByRole("button", { name: "Lancer le sondage" }).click();
  await expect(page.getByText("Sondage lancé.")).toBeVisible();
  sql(`update profiles set is_admin = false where id = '${playerId}'`);

  // On the home, the one community card is the poll to vote in (#1451): its answers, no result
  // before the vote.
  await page.goto("/");
  const block = page.getByRole("region", { name: "Ma communauté" });
  const poll = block.getByRole("article", { name: question });
  await expect(poll).toBeVisible();
  await expect(poll.getByText(/\d+ %/)).toHaveCount(0);

  // One tap votes; the results show at once, where the player is.
  await poll.getByRole("button", { name: answers[1] }).click();
  await expect(poll.getByRole("status")).toHaveText("Merci, ton vote est compté.");
  await expect(poll.getByLabel(`${answers[1]} : 100 %, ton vote`)).toBeVisible();
  await expect(poll.getByText("1 vote", { exact: true })).toBeVisible();

  // Back later, the vote is kept: the community page shows the results, no answer to tap; the home
  // card moves on to something else.
  await page.goto("/communaute");
  const voted = page.getByRole("article", { name: question });
  await expect(voted.getByLabel(`${answers[0]} : 0 %`)).toBeVisible();
  await expect(voted.getByRole("button")).toHaveCount(0);

  sql(`delete from polls where question = '${question}'`);
});

test("an episode published by the admin is the community card of the home", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const title = `E2E Épisode ${Date.now() % 1000000}`;
  const link = "https://example.test/e2e-episode";

  const player = newPlayer("episode");
  await page.goto("/connexion");
  await signUp(page, player);
  const playerId = sql(`select id from auth.users where email = '${player.email}'`);

  try {
    // The admin announces the episode from the back-office.
    sql(`update profiles set is_admin = true where id = '${playerId}'`);
    await passSecondFactor(page);
    await page.goto("/admin/communaute");
    await page.getByRole("radio", { name: "Nouvel épisode" }).check({ force: true });
    await page.getByLabel(/^Titre/).fill(title);
    await page.getByLabel(/^Lien/).fill(link);
    await page.getByRole("button", { name: "Publier maintenant" }).click();
    await expect(page.getByText("Annonce publiée ou programmée.")).toBeVisible();
    sql(`update profiles set is_admin = false where id = '${playerId}'`);

    // On the home, the one community card (#1451): an open poll would come first, and the shared
    // pre-production may hold one, so the episode is looked for only without one.
    await page.goto("/");
    const block = page.getByRole("region", { name: "Ma communauté" });
    await expect(block).toBeVisible();
    if (sql("select count(*) from polls where closes_at > now()") === "0") {
      await expect(block.getByText(title)).toBeVisible();
    }

    // « Tout voir » keeps every announcement, the episode with it.
    await block.getByRole("link", { name: /^Tout voir/ }).click();
    await expect(page).toHaveURL(/\/communaute$/);
    await expect(page.getByText(title)).toBeVisible();
  } finally {
    sql(`delete from announcements where title = '${title}'`);
  }
});

test("a new podcast episode arrives ready to publish, then is an announcement", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const tag = `${Date.now() % 1000000}`;
  const title = `E2E Nouvel épisode ${tag}`;

  const player = newPlayer("feed");
  await page.goto("/connexion");
  await signUp(page, player);
  const playerId = sql(`select id from auth.users where email = '${player.email}'`);

  try {
    // The scheduled task stored the episode (service_role): the admin finds it ready.
    sql(`insert into podcast_episodes (guid, title, subtitle, link, published_at)
         values ('e2e-${tag}', '${title}', 'Un entretien', 'https://example.test/e2e-${tag}', now())`);
    sql(`update profiles set is_admin = true where id = '${playerId}'`);
    await passSecondFactor(page);
    await page.goto("/admin/communaute");
    const ready = page.getByRole("region", { name: "Prêtes à publier" });
    await expect(ready.getByText(title)).toBeVisible();

    // « Modifier » opens the usual form, already filled.
    await ready.getByRole("link", { name: `Modifier « ${title} »` }).click();
    await expect(page.getByLabel(/^Titre/)).toHaveValue(title);
    await expect(page.getByLabel(/^Lien/)).toHaveValue(`https://example.test/e2e-${tag}`);

    // « Publier » settles the proposal: it leaves the ready list.
    await page.goto("/admin/communaute");
    await page.getByRole("button", { name: `Publier « ${title} »` }).click();
    await expect(page.getByRole("button", { name: `Publier « ${title} »` })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "En ligne" }).getByText(title)).toBeVisible();
  } finally {
    sql(`update profiles set is_admin = false where id = '${playerId}'`);
    sql(`delete from announcements where title = '${title}'`);
    sql(`delete from podcast_episodes where guid = 'e2e-${tag}'`);
  }
});
