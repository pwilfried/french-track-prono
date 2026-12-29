import { expect, test } from "./fixtures";

import { worldAthleticsPoints } from "../src/domain/world-athletics-points";
import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin saves one results sheet: prediction points and the Manager head-to-head follow, with no click on Calculer", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const names = ["Alpha", "Bravo", "Charlie", "Delta"].map((n) => `${n} Feuille ${tag}`);
  const [alpha, bravo, charlie, delta] = names as [string, string, string, string];
  const ids = names.map((name, n) =>
    sql(`insert into athletes (slug, name, country_code, gender, manager_price)
         values ('e2e-sheet-${n}-${tag}', '${name}', 'FRA', 'F', 10) returning id`),
  );
  for (const id of ids) {
    sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
         values ('${id}', '100 m', true)`);
  }
  const idOf = (n: number) => ids[n]!;

  // Charlie already has a better PB than the mark the sheet will tick « PB » (#2396).
  sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, source)
       values ('${ids[2]}', '100 m', 'pr', '11.20', 11.20, '2020-07-01', 'admin')`);

  // A competition of its own: one 100 m with the four athletes, its predictions open for now.
  const competition = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('sheet-${tag}', 'Meeting Feuille ${tag}', current_date, current_date + 1) returning id`);
  const slug = `sheet-100-${tag}`;
  const event =
    sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    values ('${competition}', '${slug}', '100 m', 'F', now() + interval '1 day',
            now() + interval '1 day') returning id`);
  sql(`insert into entries (event_id, athlete_id)
       select '${event}', id from athletes where slug like 'e2e-sheet-_-${tag}'`);

  const admin = newPlayer("sheet-admin");
  await page.goto("/connexion");
  await signUp(page, admin);
  const adminId = sql(`select id from auth.users where email = '${admin.email}'`);
  const rivalId = sql(`with u as (
      insert into auth.users (id, email)
      values (gen_random_uuid(), 'e2e-sheet-rival-${tag}@example.test') returning id
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, 'Rival Feuille ${tag}', now() from u returning id`);

  // The admin predicts Alpha, Bravo, Charlie.
  sql(`insert into predictions (user_id, event_id, p1, p2, p3)
       values ('${adminId}', '${event}', '${idOf(0)}', '${idOf(1)}', '${idOf(2)}')`);

  // A Manager league of two: closing the mercato draws one head-to-head on the competition. The
  // admin lines up Alpha, the rival Delta; then the event starts.
  const league = sql(`insert into manager_leagues (name, owner_id, rules, competition_ids)
    select 'Feuille ${tag}', '${adminId}',
           rules || '{"bonuses": {"first": 50, "second": 30, "third": 20, "personal_best": 20,
                                  "season_best": 10, "national_record": 40, "area_record": 60,
                                  "world_record": 100}}',
           array['${competition}']::uuid[]
    from manager_rules returning id`);
  sql(`insert into manager_members (league_id, user_id)
       values ('${league}', '${adminId}'), ('${league}', '${rivalId}')`);
  // Opened and closed in one statement, once both players are in: a mercato opened in the past
  // while the league is still empty is closed by the minute cron (manager-rounds), which draws an
  // empty schedule and leaves « La journée » without a head-to-head (#2223, as in #1239).
  sql(`update manager_leagues set mercato_opened_at = now() - interval '3 days',
         mercato_closed_at = now() where id = '${league}'`);
  expect(
    sql(`select count(*) from manager_fixtures where league_id = '${league}' and round = 1`),
  ).toBe("1");
  sql(`insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
       values ('${league}', '${competition}', '${adminId}', array['${idOf(0)}']::uuid[]),
              ('${league}', '${competition}', '${rivalId}', array['${idOf(3)}']::uuid[])`);
  sql(`update events set starts_at = now() - interval '1 hour', lock_at = now() - interval '1 hour'
       where id = '${event}'`);
  sql(`update profiles set is_admin = true where id = '${adminId}'`);
  await passSecondFactor(page);

  // One sheet per event, reached from the event.
  await page.goto(`/admin/${slug}`);
  await page.getByRole("link", { name: "Saisir la feuille de résultats" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Feuille de résultats");

  // The lined-up athletes come first and are flagged until entered.
  const cards = page.locator("form ol > li");
  await expect(cards.nth(0)).toContainText("Aligné · à saisir");
  await expect(cards.nth(1)).toContainText("Aligné · à saisir");
  await expect(page.getByText("2 athlètes alignés sans performance (sur 2)")).toBeVisible();

  const card = (name: string) => page.getByRole("listitem", { name, exact: true });

  // On a phone, no field leaves its card and the page does not scroll sideways (#2772).
  const phone = page.viewportSize()!;
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: phone.height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    const overflowing = await cards.evaluateAll((items) =>
      items.flatMap((item) => {
        const right = item.getBoundingClientRect().right;
        return [...item.querySelectorAll("select, input:not(.sr-only)")].filter(
          (field) => field.getBoundingClientRect().right > right,
        );
      }),
    );
    expect(overflowing).toHaveLength(0);
    // The longest status has the width it needs: the list is not squeezed below its own size.
    expect(
      await card(alpha)
        .getByLabel("Statut")
        .evaluate((select: HTMLSelectElement) => {
          const free = select.cloneNode(true) as HTMLSelectElement;
          free.style.cssText = "position:absolute;width:auto;min-width:0";
          select.after(free);
          const needed = free.offsetWidth;
          free.remove();
          return select.offsetWidth >= needed;
        }),
    ).toBe(true);
  }
  await page.setViewportSize(phone);

  // A finisher with neither a place nor a mark is refused.
  await card(charlie).getByLabel("Statut").selectOption({ label: "Arrivé" });
  // The check before sending (#1303) refuses it already.
  await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    "Un athlète arrivé a besoin d'une place ou d'une marque.",
  );

  // Alpha wins with a personal best, Bravo completes the podium without a mark, Charlie with a
  // « PB » his page contradicts, Delta finishes 4th.
  await card(alpha).getByLabel("Place").fill("1");
  await card(alpha).getByLabel("Marque", { exact: true }).fill("10,9");
  await card(alpha).getByText("PB", { exact: true }).click();
  await card(bravo).getByLabel("Place").fill("2");
  await card(charlie).getByLabel("Place").fill("3");
  await card(charlie).getByLabel("Marque", { exact: true }).fill("11.40");
  await card(charlie).getByText("PB", { exact: true }).click();
  await card(delta).getByLabel("Place").fill("4");
  await card(delta).getByLabel("Marque", { exact: true }).fill("11.50");
  // #1303: nothing is sent before the check, then « Envoyer ».
  await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
  const review = page.getByRole("dialog", { name: "Vérifie avant d'envoyer" });
  await expect(review).toContainText(`${charlie} : PB coché à 11.40, mais sa fiche a déjà 11.20.`);
  await review.getByRole("button", { name: "Envoyer" }).click();

  // Back on the event: the podium is drawn from the sheet and the prediction points are computed.
  await page.waitForURL(new RegExp(`/admin/${slug}\\?enregistre=1$`));
  await expect(page.getByText("Points calculés pour 1 joueur.")).toBeVisible();
  expect(
    sql(`select string_agg(a.name || ':' || r.rank, ',' order by r.rank)
         from results r join athletes a on a.id = r.athlete_id where r.event_id = '${event}'`),
  ).toBe(`${alpha}:1,${bravo}:2,${charlie}:3`);
  expect(
    sql(`select count(*) from admin_actions
         where action = 'run_manager_scoring' and admin_id = '${adminId}'`),
  ).toBe("1");

  // The records follow the whole sheet (#2396): Delta's from the 4th place, Charlie's PB kept.
  expect(
    sql(`select string_agg(a.name || ':' || r.mark, ',' order by a.name)
         from athlete_records r join athletes a on a.id = r.athlete_id
         where a.slug like 'e2e-sheet-_-${tag}' and r.kind = 'pr'`),
  ).toBe(`${alpha}:10.90,${charlie}:11.20,${delta}:11.50`);

  // As a player: the prediction points on the event...
  sql(`update profiles set is_admin = false where id = '${adminId}'`);
  await page.goto(`/epreuves/${slug}`);
  await expect(page.locator('main:not([aria-busy="true"])')).toContainText("+12 pts");

  // ...and the score of the head-to-head in the Manager league: the tables divided by 10 and the
  // bonuses, without the prediction points (#1031).
  const tables = (mark: number) => Math.floor(worldAthleticsPoints("100 m", "F", mark)! / 10);
  const mine = tables(10.9) + 50 + 20;
  const theirs = tables(11.5);
  await page.goto(`/manager/${league}/journee/1`);
  await page
    .getByRole("listitem", { name: "Ma confrontation" })
    .getByRole("link", { name: /Voir la confrontation/ })
    .click();
  const summary = page.getByRole("region", { name: "Résultat de la confrontation" });
  await expect(summary).toContainText("Victoire +3");
  // The scores are on the stadiums (#775): the rival's at the top, « Mon stade » at the bottom.
  const stadium = page.getByRole("region", { name: "Le stade de la confrontation" });
  await expect(stadium.getByRole("heading", { name: /^Stade de/ })).toContainText(`${theirs}`);
  await expect(stadium.getByRole("heading", { name: /^Mon stade/ })).toContainText(`${mine}`);

  // The season of this league is over with its only matchday: the admin is champion (#3012).
  await page.goto(`/manager/${league}`);
  await expect(page.getByRole("heading", { name: "Tu es champion" })).toBeVisible();

  // The winner did not finish after all: before sending, the admin reads that a finished season
  // may change.
  sql(`update profiles set is_admin = true where id = '${adminId}'`);
  await page.goto(`/admin/${slug}/performances`);
  await card(alpha).getByLabel("Statut").selectOption({ label: "Abandon" });
  await card(bravo).getByLabel("Place").fill("1");
  await card(charlie).getByLabel("Place").fill("2");
  await card(delta).getByLabel("Place").fill("3");
  await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
  await expect(review).toContainText("1 saison Manager finie");
  await review.getByRole("button", { name: "Envoyer" }).click();
  await page.waitForURL(new RegExp(`/admin/${slug}\\?enregistre=1$`));
  sql(`update profiles set is_admin = false where id = '${adminId}'`);

  // The league, the standings and the end of the season crown the same player, and say why.
  const rival = `Rival Feuille ${tag}`;
  const why = `Résultat corrigé : ${rival} passe devant toi et prend le titre.`;
  const firstRow = (table: string) =>
    page.getByRole("table", { name: table }).getByRole("row").nth(1);
  await page.goto(`/manager/${league}`);
  await expect(page.getByRole("heading", { name: "Tu finis 2e sur 2" })).toBeVisible();
  await expect(page.getByText(why)).toBeVisible();
  await expect(firstRow("Classement final du championnat")).toContainText(rival);
  await page.goto(`/manager/${league}/classement`);
  await expect(page.getByText("Saison terminée : le classement est figé.")).toBeVisible();
  await expect(firstRow("Classement du championnat")).toContainText(rival);
  await page.goto(`/manager/${league}/fin-de-saison`);
  await expect(page.getByRole("heading", { name: "Tu finis 2e sur 2" })).toBeVisible();
  await expect(page.getByText(why)).toBeVisible();
  await expect(firstRow("Classement final du championnat")).toContainText(rival);

  sql(`delete from manager_leagues where id = '${league}'`);
  sql(`delete from competitions where id = '${competition}'`);
  sql(`delete from athletes where slug like 'e2e-sheet-_-${tag}'`);
  sql(`delete from auth.users where id = '${rivalId}'`);
});
