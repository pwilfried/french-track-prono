import { expect } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { chooseSeason, createLeague, test } from "./manager-season";
import { newPlayer, signUp } from "./players";

test("a player joins a public Manager league in one tap and a private one by its link", async ({
  browser,
  season,
}) => {
  // Pre-production is slow: the journey has three players' worth of sign-ups and joins (#1695).
  test.slow();
  const tag = `${Date.now() % 1000000}`;
  const open = `Sprinteurs ${tag}`;
  const closed = `Marcheurs ${tag}`;
  const creator = newPlayer("mgr-create");
  const joiner = newPlayer("mgr-join");
  const creatorPage = await (await browser.newContext()).newPage();
  const joinerPage = await (await browser.newContext()).newPage();

  // The creator makes a public league, then a private one.
  await creatorPage.goto("/manager/creer");
  await signUp(creatorPage, creator);
  await creatorPage.waitForURL(/\/manager\/creer$/);
  await creatorPage.getByLabel("Nom de la ligue").fill(open);
  await creatorPage.getByText("Ligue publique").click();
  await chooseSeason(creatorPage, season);
  await createLeague(creatorPage);
  await expect(creatorPage.getByText("1 / 4 participants, Publique")).toBeVisible();
  await creatorPage.goto("/manager/creer");
  await creatorPage.getByLabel("Nom de la ligue").fill(closed);
  await chooseSeason(creatorPage, season);
  await createLeague(creatorPage);
  await expect(creatorPage.getByRole("heading", { level: 1 })).toHaveText(closed);
  // Its creator shares the code, or the link that brings it.
  await expect(
    creatorPage.getByRole("button", { name: "Partager le lien", exact: true }),
  ).toBeVisible();
  const code = sql(`select invite_code from manager_leagues where name = '${closed}'`);

  // Another player sees the public league with its free places and joins it in one tap.
  await joinerPage.goto("/connexion?next=/manager");
  await signUp(joinerPage, joiner);
  await joinerPage.waitForURL(/\/manager$/);
  // The presentation opens at the first visit; « Passer » shows the leagues (#616, #802).
  await joinerPage.getByRole("button", { name: "Passer la présentation" }).click();
  const publics = joinerPage.getByRole("list", { name: "Ligues publiques" });
  await expect(publics.getByRole("listitem").filter({ hasText: open })).toContainText(
    "1 / 4 participants",
  );
  // The format is told before joining (#2100): 4 players over 6 competitions.
  await expect(publics.getByRole("listitem").filter({ hasText: open })).toContainText(
    "Aller-retour. Chacun affronte les autres deux fois : 6 journées.",
  );
  await expect(publics).not.toContainText(closed);
  await publics.getByRole("button", { name: `Rejoindre la ligue ${open}` }).click();
  await expect(joinerPage.getByRole("heading", { level: 1 })).toHaveText(open, {
    timeout: 60_000,
  });
  await expect(joinerPage.getByText("2 / 4 participants, Publique")).toBeVisible();
  await expect(joinerPage.getByRole("list", { name: "Participants" })).toContainText(
    creator.pseudo,
  );

  // The invite link fills in the code of the private league.
  await joinerPage.goto(`/manager/rejoindre?code=${code}`);
  await expect(joinerPage.getByLabel("Code d'invitation")).toHaveValue(code);
  await joinerPage.getByRole("button", { name: "Rejoindre la ligue" }).click();
  await expect(joinerPage.getByRole("heading", { level: 1 })).toHaveText(closed);
  await expect(joinerPage.getByText("2 / 4 participants, Privée")).toBeVisible();
  // A member who is not the creator shares the link too (#2204).
  const share = joinerPage.getByRole("button", { name: "Partager le lien", exact: true });
  await expect(share).toBeVisible();
  // The league is full: the code gives way to « Ligue complète » for everyone.
  const league = `(select id from manager_leagues where name = '${closed}')`;
  sql(`insert into manager_members (league_id, user_id)
       select ${league}, p.id from profiles p
       where p.id not in (select user_id from manager_members where league_id = ${league})
       order by p.created_at desc limit 2`);
  await joinerPage.reload();
  await expect(joinerPage.getByText("Ligue complète", { exact: true })).toBeVisible();
  await expect(share).toHaveCount(0);
  await creatorPage.reload();
  await expect(creatorPage.getByText("Ligue complète", { exact: true })).toBeVisible();
  await expect(
    creatorPage.getByRole("button", { name: "Partager le lien", exact: true }),
  ).toHaveCount(0);
  // A place freed again brings the code back.
  sql(`delete from manager_members where league_id = ${league}
       and user_id not in (select user_id from manager_members where league_id = ${league}
                           order by joined_at limit 3)`);
  await creatorPage.reload();
  await expect(
    creatorPage.getByRole("button", { name: "Partager le lien", exact: true }),
  ).toBeVisible();
});

test("joining a Manager league whose mercato is launched is refused", async ({
  browser,
  season,
}) => {
  // Two sign-ups, a league and three refused joins: on pre-production it used the whole 120 s (#2058).
  test.slow();
  const tag = `${Date.now() % 1000000}`;
  const name = `Lanceurs ${tag}`;
  const creator = newPlayer("mgr-launch");
  const late = newPlayer("mgr-late");
  const creatorPage = await (await browser.newContext()).newPage();
  const latePage = await (await browser.newContext()).newPage();

  await creatorPage.goto("/manager/creer");
  await signUp(creatorPage, creator);
  await creatorPage.waitForURL(/\/manager\/creer$/);
  await creatorPage.getByLabel("Nom de la ligue").fill(name);
  await creatorPage.getByText("Ligue publique").click();
  await chooseSeason(creatorPage, season);
  await createLeague(creatorPage);
  await expect(creatorPage.getByRole("heading", { level: 1 })).toHaveText(name);
  const code = sql(`select invite_code from manager_leagues where name = '${name}'`);
  // The mercato is launched (by the creator once the league is full, or by the job at its time).
  sql(`update manager_leagues set mercato_opened_at = now() where name = '${name}'`);

  // The invite link says why instead of the button.
  await latePage.goto(`/manager/rejoindre?code=${code}`);
  await signUp(latePage, late);
  await latePage.waitForURL(/\/manager\/rejoindre/);
  await expect(latePage.locator("main").getByRole("alert")).toContainText(
    "Le mercato de cette ligue a commencé : les inscriptions sont closes.",
  );
  await expect(latePage.getByRole("button", { name: "Rejoindre la ligue" })).toHaveCount(0);
  await expect(latePage.getByRole("link", { name: "Voir les autres ligues" })).toBeVisible();

  // Typed by hand, the code is refused too.
  await latePage.goto("/manager/rejoindre");
  await latePage.getByLabel("Code d'invitation").fill(code);
  await latePage.getByRole("button", { name: "Rejoindre la ligue" }).click();
  await expect(
    latePage.locator("main").getByText(/mercato de cette ligue a commencé/),
  ).toBeVisible();
  expect(
    sql(`select count(*) from manager_members m join manager_leagues l on l.id = m.league_id
         where l.name = '${name}'`),
  ).toBe("1");

  // Nor is the public league listed any more.
  await latePage.goto("/manager");
  // The loading skeleton (`aria-busy`) can still sit next to the streamed page for a moment (#871).
  await expect(latePage.locator('main:not([aria-busy="true"])')).not.toContainText(name);
});
