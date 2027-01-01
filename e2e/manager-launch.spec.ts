import { expect } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { mainOf } from "./fixtures";
import { chooseSeason, createLeague, test } from "./manager-season";
import { skipFirstMercatoGuide } from "./first-mercato";
import { newPlayer, signUp } from "./players";

test("the creator of a league of 6 competitions launches the mercato once 3 friends are in", async ({
  browser,
  season,
}) => {
  test.slow();
  const league = `Lanceurs ${Date.now() % 1000000}`;
  const creator = newPlayer("mgr-launch");
  const creatorPage = await (await browser.newContext()).newPage();
  await skipFirstMercatoGuide(creatorPage);

  // 4 players (#2100): 2 competitions are too few; 6 make a home-and-away of 6 matchdays.
  await creatorPage.goto("/manager/creer");
  await signUp(creatorPage, creator);
  await creatorPage.waitForURL(/\/manager\/creer$/);
  await creatorPage.getByLabel("Nom de la ligue").fill(league);
  await chooseSeason(creatorPage, season, 2);
  await expect(
    creatorPage.getByText("Il manque 1 compétition pour que 4 joueurs s'affrontent."),
  ).toBeVisible();
  await expect(creatorPage.getByRole("button", { name: "Créer la ligue" })).toBeDisabled();
  await chooseSeason(creatorPage, season, 6);
  await expect(creatorPage.getByText("6 compétitions, 4 joueurs, aller-retour")).toBeVisible();
  await createLeague(creatorPage);
  await expect(creatorPage.getByRole("heading", { level: 1 })).toHaveText(league);
  await expect(creatorPage.getByText("1 / 4 participants, Privée")).toBeVisible();
  // The format, told to every participant before the launch (#2100).
  const format = creatorPage.getByRole("region", { name: "Format de la saison" });
  await expect(format.getByText("Aller-retour")).toBeVisible();
  await expect(format.getByText("4 joueurs, 6 compétitions")).toBeVisible();
  await expect(creatorPage.getByRole("heading", { name: "Inviter des amis" })).toBeVisible();
  await expect(
    creatorPage.getByRole("button", { name: "Encore 3 joueurs attendus" }),
  ).toBeDisabled();

  // An automatic league tells the durations it holds, not the rules in force, and a save keeps
  // them (#2627).
  sql(`update manager_leagues set rules = jsonb_set(rules, '{rounds}',
         '{"firstHours": 72, "longRounds": 1, "nextHours": 6}') where name = '${league}'`);
  await creatorPage.reload();
  const held = creatorPage.getByText("Automatique, règles French Track (1er tour 72 h, puis 6 h)");
  await expect(held).toBeVisible();
  await creatorPage.getByRole("button", { name: "Enregistrer les réglages" }).click();
  await expect(creatorPage.getByText("Réglages enregistrés.")).toBeVisible();
  await creatorPage.reload();
  await expect(held).toBeVisible();
  await expect(creatorPage.getByRole("list", { name: "Calendrier des tours" })).toContainText(
    "Tour 1, 72 h",
  );

  // Custom rounds: the calendar shows the first one; no number of rounds, but the deadline of
  // the mercato, the start of the season (#1166).
  await creatorPage.getByText("Personnalisé").click();
  await creatorPage.getByRole("combobox", { name: "1er tour" }).selectOption("48");
  await creatorPage.getByRole("combobox", { name: "Tours suivants" }).selectOption("12");
  await expect(creatorPage.getByText(/^Le mercato se termine au plus tard le/)).toBeVisible();
  await creatorPage.getByRole("button", { name: "Enregistrer les réglages" }).click();
  await expect(creatorPage.getByText("Réglages enregistrés.")).toBeVisible();
  const calendar = creatorPage.getByRole("list", { name: "Calendrier des tours" });
  await expect(calendar.getByRole("listitem")).toHaveCount(1);
  await expect(calendar).toContainText("Tour 1, 48 h");

  // « Automatique » still tells the French Track durations, not those just saved (#2509).
  await creatorPage.reload();
  const [first, next] = sql(
    "select concat_ws('/', rules #>> '{rounds,firstHours}', rules #>> '{rounds,nextHours}') from manager_rules",
  ).split("/");
  await expect(
    creatorPage.getByText(
      first === next
        ? `Automatique, règles French Track (${first} h)`
        : `Automatique, règles French Track (1er tour ${first} h, puis ${next} h)`,
    ),
  ).toBeVisible();

  // Three friends join with the invite link.
  const code = sql(`select invite_code from manager_leagues where name = '${league}'`);
  for (const tag of ["mgr-friend-a", "mgr-friend-b", "mgr-friend-c"]) {
    const page = await (await browser.newContext()).newPage();
    await page.goto("/connexion?next=/manager");
    await signUp(page, newPlayer(tag));
    await page.waitForURL(/\/manager$/);
    await page.goto(`/manager/rejoindre?code=${code}`);
    await page.getByRole("button", { name: "Rejoindre la ligue" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(league);
    await page.context().close();
  }

  // The button unlocks; launching opens round 1.
  await creatorPage.reload();
  await expect(creatorPage.getByText("4 / 4 participants, Privée")).toBeVisible();
  await creatorPage.getByRole("button", { name: "Lancer le mercato maintenant" }).click();
  await creatorPage.waitForURL(/\/catalogue$/);
  await expect(creatorPage.getByText("Fin du tour dans")).toBeVisible();
  expect(
    sql(`select r.round from manager_leagues l, private.manager_open_round(l.id) r
         where l.name = '${league}'`),
  ).toBe("1");

  // The league page tells the round under way and marks it in the calendar (#925).
  const id = sql(`select id from manager_leagues where name = '${league}'`);
  await creatorPage.goto(`/manager/${id}`);
  await expect(creatorPage.getByText(/^Tour 1 en cours jusqu'au/)).toBeVisible();
  await expect(calendar.getByText("en cours", { exact: true })).toBeVisible();
});

test("the creator is told when a custom mercato ends after the first competition starts", async ({
  page,
  season,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const soon = `Meeting Proche ${tag}`;
  sql(`with c as (
         insert into competitions (slug, name, starts_on, ends_on)
         values ('manager-soon-${tag}', '${soon}', current_date + 2, current_date + 2)
         returning id
       )
       insert into manager_competitions (competition_id) select id from c`);
  try {
    await page.goto("/manager/creer");
    await signUp(page, newPlayer("mgr-soon"));
    await page.waitForURL(/\/manager\/creer$/);
    await page.getByLabel("Nom de la ligue").fill(`Pressés ${tag}`);
    await page.getByRole("searchbox", { name: "Rechercher une compétition" }).fill(soon);
    await page.getByRole("checkbox", { name: new RegExp(`^${soon}( |$)`) }).check();
    await chooseSeason(page, season, 6);
    // 7 competitions for 4 players: one competition left over as a bonus matchday.
    await expect(page.getByText("7 compétitions, 4 joueurs, aller-retour")).toBeVisible();
    await expect(
      page.getByText("Chacun affronte les autres deux fois : 6 journées, puis 1 bonus sans duel."),
    ).toBeVisible();
    await createLeague(page);
    await expect(page.getByText("1 / 4 participants, Privée")).toBeVisible();

    // A first round of 72 hours ends after the meeting in 2 days: it will not count (#1166).
    await page.getByText("Personnalisé").click();
    await page.getByRole("combobox", { name: "1er tour" }).selectOption("72");
    await page.getByRole("combobox", { name: "Tours suivants" }).selectOption("72");
    await expect(mainOf(page).getByRole("alert")).toContainText(
      `Ton mercato finira après le début de ${soon}`,
    );
    await expect(mainOf(page).getByRole("alert")).toContainText(
      `Elle ne comptera pas : la saison commencera à ${season.name} 1.`,
    );
    // Short rounds end in time: the warning goes.
    await page.getByRole("combobox", { name: "1er tour" }).selectOption("12");
    await page.getByRole("combobox", { name: "Tours suivants" }).selectOption("12");
    await expect(page.getByText("Ton mercato finira après le début")).toBeHidden();
  } finally {
    sql(`delete from competitions where slug = 'manager-soon-${tag}'`);
  }
});
