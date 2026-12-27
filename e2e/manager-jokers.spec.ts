import { expect, test, type Page } from "./fixtures";

import { giveEveryJoker, sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

/**
 * A Manager league of two whose mercato is closed: the signed-in player and a rival, two sprinters
 * each, two competitions a day apart (one head-to-head each way). `competition` is the first
 * matchday, `home` who plays at home on it.
 */
async function managerDuel(page: Page) {
  const tag = `${Date.now() % 1000000}`;
  const player = newPlayer("mjoker");
  await page.goto("/connexion");
  await signUp(page, player);
  const playerId = sql(`select id from auth.users where email = '${player.email}'`);
  const rivalPseudo = `Rival Joker ${tag}`;
  const rivalId = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-mjoker-rival-${tag}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, '${rivalPseudo}', now() from u returning id`);

  // Two sprinters each.
  const athletes = (who: string) =>
    sql(`with a as (
        insert into athletes (slug, name, country_code, gender, manager_price)
        select 'e2e-mjoker-${who}-' || n || '-${tag}', 'Joker${who} Athlete' || n || ' ${tag}', 'FRA',
               'F', 10
        from generate_series(1, 2) n returning id, slug
      ), ad as (
        insert into athlete_disciplines (athlete_id, discipline, is_primary)
        select id, '100 m', true from a
      )
      select string_agg(id::text, ',' order by slug) from a`).split(",");
  const mine = athletes("me");
  const theirs = athletes("rival");

  // Two competitions a day apart: one head-to-head each way.
  const competitions = [1, 2].map((day) => {
    const id = sql(`insert into competitions (slug, name, starts_on, ends_on)
      values ('mjoker-${day}-${tag}', 'Meeting Joker ${day} ${tag}', current_date + ${day},
              current_date + ${day}) returning id`);
    sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
         values ('${id}', 'mjoker-100-${day}-${tag}', '100 m', 'F',
                 now() + interval '${day} days', now() + interval '${day} days')`);
    return id;
  });
  const league = sql(`insert into manager_leagues (name, owner_id, rules, competition_ids)
    select 'Jokers ${tag}', '${playerId}', rules, array['${competitions.join("','")}']::uuid[]
    from manager_rules returning id`);
  // Its own hand of cards, whatever the back-office switched off (#1361).
  giveEveryJoker("manager", league);
  sql(`insert into manager_members (league_id, user_id)
       values ('${league}', '${playerId}'), ('${league}', '${rivalId}')`);
  sql(`insert into manager_rounds (league_id, round, ends_at) values ('${league}', 1, now())`);
  sql(`insert into manager_awards (league_id, athlete_id, user_id, amount, round)
       select '${league}', a.id::uuid, a.owner::uuid, 10, 1
       from (values ${[
         ...mine.map((id) => `('${id}', '${playerId}')`),
         ...theirs.map((id) => `('${id}', '${rivalId}')`),
       ].join(", ")}) as a(id, owner)`);
  // Closing the mercato draws the schedule.
  sql(`update manager_leagues set mercato_opened_at = now() - interval '2 days',
         mercato_closed_at = now() where id = '${league}'`);
  const [competition, home] = sql(`select md.competition_id || ',' || f.home_id
    from manager_matchdays md join manager_fixtures f using (league_id, round)
    where md.league_id = '${league}' and md.round = 1`).split(",");
  const slug = sql(`select slug from competitions where id = '${competition}'`);

  const cleanUp = () => {
    sql(`delete from manager_leagues where id = '${league}'`);
    sql(`delete from competitions where id in ('${competitions.join("','")}')`);
    sql(`delete from athletes where slug like 'e2e-mjoker-%-${tag}'`);
    sql(`delete from auth.users where id = '${rivalId}'`);
  };
  return { tag, player, playerId, rivalId, mine, theirs, league, competition, home, slug, cleanUp };
}

test("a participant plays a joker with their lineup and both sides see it from the lock (#1091)", async ({
  page,
}) => {
  const { tag, player, playerId, rivalId, mine, theirs, league, competition, home, slug, cleanUp } =
    await managerDuel(page);
  const target = `Jokerrival Athlete2 ${tag}`;

  // On the lineup of the first matchday: the false start card, aimed at an athlete of the rival.
  await page.goto(`/manager/${league}/alignement/${slug}`);
  const jokers = page.getByRole("region", { name: "Ta carte de la journée" });
  await expect(jokers).toContainText("Une carte par confrontation");
  await jokers.getByRole("button", { name: /Faux départ/ }).click();
  await jokers.getByRole("button", { name: target }).click();
  await expect(jokers.getByRole("status")).toHaveText(
    `Faux départ sur ${target}. Enregistré avec ton alignement.`,
  );
  await page.reload();
  await expect(
    page
      .getByRole("region", { name: "Ta carte de la journée" })
      .getByRole("button", { name: /Faux départ/ }),
  ).toHaveAttribute("aria-pressed", "true");

  // The lineups lock: both cards face up.
  const uuids = (ids: string[]) => `array['${ids.join("','")}']::uuid[]`;
  sql(`insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
       values ('${league}', '${competition}', '${playerId}', ${uuids(mine)}),
              ('${league}', '${competition}', '${rivalId}', ${uuids(theirs)})`);
  sql(`update events set lock_at = now() - interval '1 hour', starts_at = now() - interval '1 hour'
       where competition_id = '${competition}'`);
  await page.reload();
  const revealed = page.getByRole("region", { name: "Ta carte de la journée" });
  await expect(revealed).toContainText("Verrou passé, cartes révélées");
  await expect(revealed).toContainText("Faux départ");
  await expect(revealed).toContainText(target);

  await page.goto(`/manager/${league}/confrontation/1/${home}`);
  await expect(page.getByRole("region", { name: "Jokers" })).toContainText(
    `${player.pseudo} : Faux départ sur ${target}`,
  );

  cleanUp();
});

test("« Record perso » aims at a starter with a known personal best (#1250)", async ({ page }) => {
  const { tag, playerId, mine, league, competition, slug, cleanUp } = await managerDuel(page);
  // The player lines up both sprinters; only the first has a personal best on their page.
  sql(`insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
       values ('${league}', '${competition}', '${playerId}', array['${mine.join("','")}']::uuid[])`);
  sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, source)
       values ('${mine[0]}', '100 m', 'pr', '11.02', 11.02, 'admin')`);
  // The card has its own value in this competition (#2377).
  sql(`insert into scale_versions (key, value, corrects)
       values ('joker_personal_best', 2.5, '${competition}')`);
  const [first, second] = [1, 2].map((n) => `Jokerme Athlete${n} ${tag}`);

  await page.goto(`/manager/${league}/alignement/${slug}`);
  const jokers = page.getByRole("region", { name: "Ta carte de la journée" });
  await jokers.getByRole("button", { name: /Record perso/ }).click();
  await expect(jokers).toContainText("ses points ×2,5.");
  await expect(jokers).toContainText("Record perso : qui va casser son chrono ?");
  await expect(
    jokers.getByRole("button", { name: `${second} — pas de record connu` }),
  ).toBeDisabled();
  await jokers.getByRole("button", { name: `${first} — record : 11,02 s` }).click();
  await expect(jokers.getByRole("status")).toHaveText(
    `Record perso sur ${first} : record battu = points ×2,5.`,
  );
  // The record is copied with the card.
  expect(
    sql(`select record_mark from manager_joker_plays
         where league_id = '${league}' and user_id = '${playerId}' and kind = 'personal_best'`),
  ).toBe("11.02");

  cleanUp();
});

test("« Scout » shows the rival's lineup, « Transfert express » swaps an athlete (#1249)", async ({
  page,
}) => {
  const { tag, playerId, rivalId, mine, theirs, league, competition, slug, cleanUp } =
    await managerDuel(page);
  // The rival lines up both sprinters; a sprinter is still free in the league.
  sql(`insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
       values ('${league}', '${competition}', '${rivalId}', array['${theirs.join("','")}']::uuid[])`);
  const freeName = `Jokerfree Athlete ${tag}`;
  const free = sql(`with a as (
      insert into athletes (slug, name, country_code, gender, manager_price)
      values ('e2e-mjoker-free-1-${tag}', '${freeName}', 'FRA', 'F', 10) returning id
    ), ad as (
      insert into athlete_disciplines (athlete_id, discipline, is_primary)
      select id, '100 m', true from a
    )
    select id from a`);

  // « Scout », confirmed, shows the rival's starters of now.
  await page.goto(`/manager/${league}/alignement/${slug}`);
  const jokers = page.getByRole("region", { name: "Ta carte de la journée" });
  await jokers.getByRole("button", { name: /Scout/ }).click();
  await jokers.getByRole("button", { name: "Lancer le Scout" }).click();
  await expect(jokers).toContainText("L'alignement de ton adversaire, à l'instant");
  await expect(jokers).toContainText(`Jokerrival Athlete1 ${tag}`);
  await expect(jokers).toContainText("Pas de capitaine posé");
  await expect(jokers.getByRole("button", { name: /Capitaine/ })).toBeDisabled();

  // « Transfert express » from the team page: a sprinter let go, the free one signed.
  const out = `Jokerme Athlete1 ${tag}`;
  await page.goto(`/manager/${league}/equipe`);
  await page.getByRole("button", { name: /Transfert express, 1 par saison/ }).click();
  const transfer = page.getByRole("dialog", { name: "Transfert express" });
  await transfer.getByRole("button", { name: new RegExp(out) }).click();
  await transfer.getByRole("button", { name: new RegExp(freeName) }).click();
  await expect(transfer).toContainText(`${freeName} remplace ${out}.`);
  await transfer.getByRole("button", { name: "Signer le transfert" }).click();
  await expect(transfer.getByRole("status")).toContainText(
    `${freeName} rejoint ton équipe à la place de ${out}.`,
  );
  await transfer.getByRole("button", { name: "Voir mon équipe" }).click();
  // The sheet shows « Signé » until « Voir mon équipe »; the confirmation then stays on the page.
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: `${freeName} signe chez toi ! Plus de Transfert express cette saison.` }),
  ).toBeVisible();
  expect(
    sql(`select string_agg(athlete_id::text, ',' order by athlete_id) from manager_awards
         where league_id = '${league}' and user_id = '${playerId}'`),
  ).toBe([mine[1], free].sort().join(","));
  await page.reload();
  await expect(
    page.getByRole("status").filter({
      hasText: `Transfert express joué : ${freeName} a remplacé ${out}.`,
    }),
  ).toBeVisible();

  cleanUp();
});
