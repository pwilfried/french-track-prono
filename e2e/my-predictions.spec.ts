import { expect, test } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

test("a podium placed shows in « Posés », then in « Corrigés » with its points once scored; another player never sees it (#1347)", async ({
  page,
  browser,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const competitionName = `Meeting Pronos ${tag}`;
  const competitionSlug = `my-predictions-${tag}`;
  const names = ["Alpha", "Bravo", "Charlie"].map((n) => `${n} Pronos ${tag}`);
  const ids = names.map((name, n) =>
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('my-predictions-${n}-${tag}', '${name}', 'FRA', 'F') returning id`),
  );
  // A competition of its own: one final whose predictions lock in half an hour: « À faire » reads the 200 first finals to lock, so
  // it locks before the finals the other tests leave open (two hours).
  const competition = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('${competitionSlug}', '${competitionName}', current_date, current_date + 1)
    returning id`);
  const slug = `my-predictions-100-${tag}`;
  const event =
    sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    values ('${competition}', '${slug}', '100 m', 'F', now() + interval '40 minutes',
            now() + interval '30 minutes') returning id`);
  sql(`insert into entries (event_id, athlete_id)
       select '${event}', id from athletes where slug like 'my-predictions-_-${tag}'`);

  try {
    const player = newPlayer("my-predictions");
    await page.goto("/connexion?next=/mes-pronos");
    await signUp(page, player);

    // « Mes pronos » is reached from the rail of the « Compétitions » tab, the dot counting the
    // finals to do.
    await page.goto("/competitions");
    const rail = page.getByRole("navigation", { name: "Le jeu" });
    await rail.getByRole("link", { name: /Mes pronos.*à pronostiquer/ }).click();
    await page.waitForURL(/\/mes-pronos/);

    // « À faire »: the final, with « Pronostiquer » to its page.
    const chips = page.getByRole("navigation", { name: "Mes pronos à afficher" });
    await chips.getByRole("link", { name: /^À faire/ }).click();
    // The chip navigates and the list streams in: wait for the settled page, not a duration.
    await page.waitForURL(/puce=a-faire/);
    await expect(page.locator('main:not([aria-busy="true"])')).toBeVisible({ timeout: 15_000 });
    const toDo = page.locator("main li").filter({ hasText: competitionName });
    await expect(toDo).toContainText("100 m", { timeout: 15_000 });
    await expect(toDo.getByRole("link", { name: "Pronostiquer" })).toHaveAttribute(
      "href",
      `/epreuves/${slug}`,
    );

    // The player places a podium (the form is tested in prediction.spec.ts).
    const userId = sql(`select id from auth.users where email = '${player.email}'`);
    sql(`insert into predictions (user_id, event_id, p1, p2, p3)
         values ('${userId}', '${event}', '${ids[0]}', '${ids[1]}', '${ids[2]}')`);

    // « Posés »: the podium, editable until the lock; no more in « À faire ». The card is the
    // `ul > li`: the podium inside is an `ol` of `li` that would also match the name.
    await page.goto("/mes-pronos?puce=poses");
    const placed = page.locator("main ul > li").filter({ hasText: names[0]! });
    await expect(placed).toContainText(names[1]!);
    await expect(placed).toContainText(names[2]!);
    await expect(placed).toContainText("Modifiable jusqu'à");
    await expect(placed.getByRole("link", { name: "Modifier" })).toHaveAttribute(
      "href",
      `/epreuves/${slug}`,
    );
    await page.goto("/mes-pronos?puce=a-faire");
    // The loading skeleton (`aria-busy`) can still sit next to the streamed page for a moment.
    const toDoPage = page.locator('main:not([aria-busy="true"])');
    await expect(toDoPage).toBeVisible();
    await expect(toDoPage.locator("li").filter({ hasText: competitionName })).toHaveCount(0);

    // Another player, before the lock: their « Mes pronos » never holds the first one's podium,
    // and the final is still to do for them.
    const other = await browser.newContext();
    try {
      const otherPage = await other.newPage();
      await otherPage.goto("/connexion?next=/mes-pronos");
      await signUp(otherPage, newPlayer("my-predictions-other"));
      await otherPage.goto("/mes-pronos?puce=poses");
      await expect(otherPage.getByText("Aucun prono en attente de résultat.")).toBeVisible();
      await otherPage.goto("/mes-pronos?puce=a-faire");
      await expect(otherPage.locator("main li").filter({ hasText: competitionName })).toBeVisible();
    } finally {
      await other.close();
    }

    // The final locks, its result comes in and the points are computed (as the back-office does).
    sql(`update events set lock_at = now() - interval '1 minute' where id = '${event}'`);
    sql(`insert into results (event_id, athlete_id, rank) values
      ('${event}', '${ids[0]}', 1), ('${event}', '${ids[1]}', 2), ('${event}', '${ids[2]}', 3)`);
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
      values ('${userId}', '${competition}', '${event}', 'prediction', 12, 'prediction',
              '{"reasons":[{"kind":"exact","slot":1},{"kind":"exact","slot":2},{"kind":"exact","slot":3},{"kind":"perfect_podium"}]}'::jsonb)`);

    // « Corrigés », reached by the old « Mes points » link, the competition kept: the podium with
    // its points and why, and the total of the evening.
    await page.goto(`/mes-points?competition=${competitionSlug}`);
    await page.waitForURL(
      new RegExp(`/mes-pronos\\?puce=corriges&competition=${competitionSlug}$`),
    );
    const scored = page.locator("main ul > li").filter({ hasText: names[0]! });
    await expect(scored).toContainText("+12 pts");
    await expect(scored).toContainText("Podium parfait 🎯");
    await expect(scored.getByText("bonne place")).toHaveCount(3);
    // No more in « Posés ».
    await page.goto("/mes-pronos?puce=poses");
    await expect(page.getByText("Aucun prono en attente de résultat.")).toBeVisible();
  } finally {
    deleteCompetition(competitionSlug);
    sql(`delete from athletes where slug like 'my-predictions-_-${tag}'`);
  }
});
