import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { comingCompetition, deleteCompetition } from "./competitions";
import { countInLeagues, newPlayer, signUp } from "./players";

/**
 * #1202: a member who leaves keeps their place and points in the league ranking, with the mention
 * « a quitté la ligue », and may come back; the creator removes a member, who stays in the ranking
 * too, « retiré de la ligue ».
 */
test("a member who leaves stays in the ranking, and the creator removes a member", async ({
  browser,
}) => {
  const owner = newPlayer("depart-own");
  const leaver = newPlayer("depart-left");
  const removed = newPlayer("depart-rem");
  const competition = comingCompetition(`e2e-depart-${Date.now() % 1000000}`);
  // A second event, still to predict: the league stays open to the one who comes back.
  sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${competition}-200m', '200 m', 'F', now() + interval '340 days',
           now() + interval '340 days'
    from competitions where slug = '${competition}'`);
  const ownerPage = await (await browser.newContext()).newPage();
  const leaverPage = await (await browser.newContext()).newPage();
  const removedPage = await (await browser.newContext()).newPage();

  // The creator makes a league; two friends join it with the code.
  await ownerPage.goto(`/ligues/creer?competition=${competition}`);
  await signUp(ownerPage, owner);
  await ownerPage.waitForURL(/\/ligues\/creer/);
  await ownerPage.getByLabel("Nom de la ligue").fill("Les Partants E2E");
  await ownerPage.getByRole("button", { name: "Créer la ligue" }).click();
  await expect(ownerPage.getByText("Ligue créée", { exact: true })).toBeVisible();
  const leagueUrl = ownerPage.url().split("?")[0]!;
  const code = (
    await ownerPage
      .locator("p")
      .getByText(/^[A-Z0-9]{3} ?[A-Z0-9]{3}$/)
      .innerText()
  ).replace(/\s/g, "");
  for (const [page, player] of [
    [leaverPage, leaver],
    [removedPage, removed],
  ] as const) {
    await page.goto(`/rejoindre/${code}`);
    await signUp(page, player);
    await page.waitForURL(new RegExp(`/rejoindre/${code}$`));
    await page.getByRole("button", { name: "Rejoindre la ligue" }).click();
    await page.waitForURL((url) => url.href.startsWith(leagueUrl));
  }

  // The 100 m locks once they are all in, and scores: 10 points each, added to the league.
  sql(`update events set lock_at = now(), starts_at = now() where slug = '${competition}-100m'`);
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
    select u.id, e.competition_id, e.id, 'prediction', 10, 'prediction',
           jsonb_build_object('reasons', '[{"kind":"exact","slot":1}]'::jsonb)
    from auth.users u, events e
    where u.email in ('${owner.email}', '${leaver.email}', '${removed.email}')
      and e.slug = '${competition}-100m'`);
  countInLeagues(competition);

  // A member leaves: a box says what stays, « Rester » or « Quitter ».
  await leaverPage.goto(`${leagueUrl}?onglet=membres`);
  await leaverPage.getByRole("button", { name: "Quitter la ligue" }).click();
  await expect(
    leaverPage.getByText(/Tes 10 points et ta place restent au classement/),
  ).toBeVisible();
  await leaverPage.getByRole("button", { name: "Quitter", exact: true }).click();
  await leaverPage.waitForURL(/\/ligues\?quittee=/);
  await expect(leaverPage.getByText("Tu as quitté Les Partants E2E")).toBeVisible();
  await expect(
    leaverPage.getByText(/Ta place reste au classement : \d+(er|e) · 10\spts/),
  ).toBeVisible();

  // The others still see them in the ranking, with their points and the mention.
  await ownerPage.goto(`${leagueUrl}?onglet=classement`);
  const ranking = ownerPage.getByRole("list", { name: "Classement" });
  const leaverRow = ranking.getByRole("listitem").filter({ hasText: leaver.pseudo });
  await expect(leaverRow).toContainText("a quitté la ligue, points gardés");
  await expect(leaverRow).toContainText("10");

  // The creator removes the other friend: their points stay too, a place frees up.
  await ownerPage.goto(`${leagueUrl}?onglet=membres`);
  await ownerPage.getByRole("button", { name: `Retirer ${removed.pseudo} de la ligue` }).click();
  await expect(
    ownerPage.getByText(/Ses 10 points et sa place restent au classement/),
  ).toBeVisible();
  await ownerPage.getByRole("button", { name: "Retirer", exact: true }).click();
  await expect(
    ownerPage.getByText(`${removed.pseudo} a été retiré.`, { exact: false }),
  ).toBeVisible();
  await ownerPage.goto(`${leagueUrl}?onglet=classement`);
  await expect(ranking.getByRole("listitem").filter({ hasText: removed.pseudo })).toContainText(
    "retiré de la ligue, points gardés",
  );

  // The member removed no longer sees the league.
  await removedPage.goto(`${leagueUrl}?onglet=classement`);
  await expect(removedPage.getByRole("list", { name: "Classement" })).toHaveCount(0);

  // The member who left comes back in one tap: present again, the points of before kept.
  await leaverPage.getByRole("button", { name: "Revenir dans la ligue" }).click();
  await leaverPage.waitForURL((url) => url.href.startsWith(leagueUrl));
  const back = leaverPage
    .getByRole("list", { name: "Classement" })
    .getByRole("listitem")
    .filter({ hasText: leaver.pseudo });
  await expect(back).toContainText("10");
  await expect(back).not.toContainText("a quitté la ligue");

  deleteCompetition(competition);
});
