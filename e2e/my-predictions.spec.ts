import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

test("tonight's finals are chained from « À jouer », placed, then scored; another player never sees the podiums (#1347, #1445)", async ({
  page,
  browser,
}) => {
  // Up to five more minutes when a final of another competition locks first (see below).
  test.setTimeout(test.info().timeout + 5 * 60_000);
  const tag = `${Date.now() % 1000000}`;
  const competitionName = `Meeting Pronos ${tag}`;
  const competitionSlug = `my-predictions-${tag}`;
  const names = ["Alpha", "Bravo", "Charlie"].map((n) => `${n} Pronos ${tag}`);
  const ids = names.map((name, n) =>
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('my-predictions-${n}-${tag}', '${name}', 'FRA', 'F') returning id`),
  );
  // A competition of its own: two finals of one evening. « À jouer » puts first the evening of
  // the open final that locks first, and the reader keeps only the 200 open finals that lock
  // first: the demo set has finals at fixed evening times (Paris), and the adapter tests leave
  // open finals locking within the hour, so ours lock before every other open final (see below).
  const competition = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('${competitionSlug}', '${competitionName}', current_date, current_date + 1)
    returning id`);
  const final = (discipline: string, slug: string, minutes: number) => {
    const lock = `now() + interval '${minutes} minutes'`;
    const event =
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      values ('${competition}', '${slug}', '${discipline}', 'F',
              ${lock} + interval '10 minutes', ${lock})
      returning id`);
    sql(`insert into entries (event_id, athlete_id)
         select '${event}', id from athletes where slug like 'my-predictions-_-${tag}'`);
    return event;
  };
  const slug100 = `my-predictions-100-${tag}`;
  const slug200 = `my-predictions-200-${tag}`;
  // The time left before the earliest other open lock changes with the hour of the run: lock
  // before it, counted from now (never under 3 minutes, time to place both; never over 30).
  const otherLock = Number(
    sql(`select coalesce(floor(extract(epoch from min(lock_at) - now()) / 60), 60)
         from events where lock_at > now() and competition_id <> '${competition}'`),
  );
  const first = Math.max(3, Math.min(30, otherLock - 2));
  const event100 = final("100 m", slug100, first);
  final("200 m", slug200, first + 1);
  const name100 = /100\s+m femmes/;
  const name200 = /200\s+m femmes/;

  try {
    const player = newPlayer("my-predictions");
    await page.goto("/connexion?next=/mes-pronos");
    await signUp(page, player);

    // « Mes pronos » is reached from the rail of the « Compétitions » tab, the dot counting the
    // finals to do within 24 hours.
    await page.goto("/competitions");
    const rail = page.getByRole("navigation", { name: "Le jeu" });
    await rail.getByRole("link", { name: /Mes pronos.*à pronostiquer dans les 24 h/ }).click();
    await page.waitForURL(/\/mes-pronos/);

    // « À jouer » shows the evening that locks first, which can be another competition's (the demo
    // data has finals tonight): the test only relies on its own lines, present once everything is
    // unfolded, and starts its chain from the URL « Choisir mes finales » builds (#1445).
    const chips = page.getByRole("navigation", { name: "Mes pronos à afficher" });
    // A player without a league sees « Ce soir » in place of « À jouer » (#1842).
    await chips.getByRole("link", { name: /^Ce soir/ }).click();
    await page.waitForURL(/puce=a-jouer/);
    await page.goto("/mes-pronos?puce=a-jouer&tout=1");
    await expect(page.locator(`main a[href="/epreuves/${slug100}"]`)).toHaveCount(1, {
      timeout: 15_000,
    });
    // Every other open final stays one tap away (#1738).
    await expect(
      page.getByRole("link", { name: "Voir toutes les finales ouvertes" }),
    ).toHaveAttribute("href", "/competitions");
    await page.goto(
      `/epreuves/${slug100}?${new URLSearchParams({ soiree: `${slug100},${slug200}` })}`,
    );
    for (const [slug, next] of [
      [slug100, new RegExp(`/epreuves/${slug200}\\?soiree=`)],
      [slug200, /\/mes-pronos\?puce=a-jouer$/],
    ] as const) {
      await page.waitForURL(new RegExp(`/epreuves/${slug}\\?soiree=`));
      // By name, in podium order: the start list has no guaranteed order, and the results below
      // are the same three athletes in the same order (#1507).
      for (const name of names) {
        await page.locator("li > button[aria-pressed]").filter({ hasText: name }).click();
      }
      const save = page.getByRole("button", { name: "Enregistrer mon podium" });
      await save.scrollIntoViewIfNeeded();
      await save.click();
      await page.waitForURL(next);
    }

    // « Posés »: both podiums, editable until the lock.
    await page.goto("/mes-pronos?puce=poses");
    const placed = page.locator("main ul > li").filter({ hasText: name100 });
    await expect(placed).toContainText(names[0]!);
    await expect(placed).toContainText("Modifiable jusqu'à");
    await expect(placed.getByRole("link", { name: "Modifier" })).toHaveAttribute(
      "href",
      `/epreuves/${slug100}`,
    );
    await expect(page.locator("main ul > li").filter({ hasText: name200 })).toBeVisible();

    // Another player, before the lock: their « Mes pronos » never holds the first one's podiums,
    // and the finals are still to do for them.
    const other = await browser.newContext();
    try {
      const otherPage = await other.newPage();
      await otherPage.goto("/connexion?next=/mes-pronos");
      await signUp(otherPage, newPlayer("my-predictions-other"));
      await otherPage.goto("/mes-pronos?puce=poses");
      await expect(otherPage.getByText("Aucun prono en attente de résultat.")).toBeVisible();
      await otherPage.goto("/mes-pronos?puce=a-jouer&tout=1");
      await expect(otherPage.locator(`main a[href="/epreuves/${slug100}"]`)).toHaveCount(1);
      await expect(otherPage.locator("main ul > li").filter({ hasText: names[0]! })).toHaveCount(0);
    } finally {
      await other.close();
    }

    // The 100 m locks, its result comes in and the points are computed (as the back-office does).
    const userId = sql(`select id from auth.users where email = '${player.email}'`);
    sql(`update events set lock_at = now() - interval '1 minute' where id = '${event100}'`);
    sql(`insert into results (event_id, athlete_id, rank) values
      ('${event100}', '${ids[0]}', 1), ('${event100}', '${ids[1]}', 2), ('${event100}', '${ids[2]}', 3)`);
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
      values ('${userId}', '${competition}', '${event100}', 'prediction', 12, 'prediction',
              '{"reasons":[{"kind":"exact","slot":1},{"kind":"exact","slot":2},{"kind":"exact","slot":3},{"kind":"perfect_podium"}]}'::jsonb)`);

    // « Corrigés », reached by the old « Mes points » link, the competition kept: the podium with
    // its points and why, and the total of the evening.
    await page.goto(`/mes-points?competition=${competitionSlug}`);
    await page.waitForURL(
      new RegExp(`/mes-pronos\\?puce=corriges&competition=${competitionSlug}$`),
    );
    const scored = page.locator("main li").filter({
      has: page.locator(`a[href="/epreuves/${slug100}"]`),
    });
    await expect(scored).toContainText("+12 pts");
    await expect(scored).toContainText("Podium parfait");
    await expect(scored.getByText("bonne place")).toHaveCount(3);
    // No more in « Posés »: only the 200 m waits for its result.
    await page.goto("/mes-pronos?puce=poses");
    await expect(page.locator("main ul > li").filter({ hasText: name200 })).toBeVisible();
    await expect(page.locator("main ul > li").filter({ hasText: name100 })).toHaveCount(0);
  } finally {
    deleteCompetition(competitionSlug);
    sql(`delete from athletes where slug like 'my-predictions-_-${tag}'`);
  }
});
