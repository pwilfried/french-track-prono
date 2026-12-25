import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

/** A French competition with one women's 100 m final per lock given, in hours from now. */
function createCompetition(tag: string, locksInHours: number[]) {
  sql(`insert into competitions (slug, name, scope, starts_on, ends_on)
    values ('${tag}', 'Test France ${tag}', 'france', current_date - 1, current_date + 4)`);
  locksInHours.forEach((hours, i) =>
    sql(`with e as (
        insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
        select id, '${tag}-f-100m-${i}', '100 m', 'F',
          now() + interval '${hours} hours', now() + interval '${hours} hours'
        from competitions where slug = '${tag}' returning id
      )
      insert into entries (event_id, athlete_id)
      select e.id, a.id from e, (select id from athletes where gender = 'F' order by id limit 4) a`),
  );
}

/** The player's podium on an event: its first three athletes. */
function predict(email: string, event: string) {
  sql(`insert into predictions (user_id, event_id, p1, p2, p3)
    select u.id, e.id, a[1], a[2], a[3]
    from auth.users u, events e,
      lateral (select array_agg(athlete_id order by athlete_id) a from entries where event_id = e.id) x
    where u.email = '${email}' and e.slug = '${event}'`);
}

test("an event of a French competition opens from its competition page", async ({ page }) => {
  const tag = `e2e-${Date.now() % 1000000}`;
  createCompetition(tag, [72]);

  try {
    await page.goto(`/competitions/${tag}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Test France ${tag}`);
    // A visitor: the big countdown, « Jouer gratuitement » back here, no ranking block (#2103).
    await expect(page.getByTestId("track-countdown")).toContainText("À jouer dans");
    await expect(page.getByRole("link", { name: "Jouer gratuitement" })).toHaveAttribute(
      "href",
      `/connexion?next=${encodeURIComponent(`/competitions/${tag}`)}`,
    );
    await expect(page.getByText("Ton classement sur cette compétition")).toHaveCount(0);
    await expect(page.getByText("Pas encore classé")).toHaveCount(0);
    // The card counts down to its lock and wears the animal of its family (#800).
    const card = page.getByRole("link", { name: /^100\sm femmes,/ });
    await expect(card).toContainText(/Ferme dans \d j/);
    await expect(card.locator('[data-animal="guepard"]')).toBeVisible();
    await card.click();

    await expect(page).toHaveURL(new RegExp(`/epreuves/${tag}-f-100m-0$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("100 m femmes");
    await expect(page.locator('main header [data-animal="guepard"]')).toBeVisible();
    await expect(
      page.locator("main").getByRole("link", { name: "Retour aux compétitions" }),
    ).toHaveAttribute(
      "href",
      new RegExp(`^/competitions\\?competition=${tag}&jour=\\d{4}-\\d{2}-\\d{2}$`),
    );
  } finally {
    sql(`delete from competitions where slug = '${tag}'`);
  }
});

test("a competition without a program says so, without a button", async ({ page }) => {
  const tag = `e2e-noprog-${Date.now() % 1000000}`;
  createCompetition(tag, []);

  try {
    await page.goto(`/competitions/${tag}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Test France ${tag}`);
    await expect(page.getByText("Programme à venir")).toBeVisible();
    await expect(page.getByTestId("track-countdown")).toHaveCount(0);
    await expect(page.locator("main").getByRole("link", { name: /^Voir les? / })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Jouer gratuitement" })).toHaveCount(0);
  } finally {
    sql(`delete from competitions where slug = '${tag}'`);
  }
});

test("the countdown aims at the first open event the player has not predicted", async ({
  page,
}) => {
  const tag = `e2e-aim-${Date.now() % 1000000}`;
  createCompetition(tag, [48, 72]);
  const player = newPlayer("aim");
  await page.goto("/connexion");
  await signUp(page, player);

  try {
    // The first event posed: the countdown and « Composer mon podium » go to the second.
    predict(player.email, `${tag}-f-100m-0`);
    await page.goto(`/competitions/${tag}`);
    const main = page.locator("main");
    await expect(main.getByRole("link", { name: "Composer mon podium" })).toHaveAttribute(
      "href",
      `/epreuves/${tag}-f-100m-1`,
    );
    await expect(page.getByTestId("track-countdown")).toContainText("À jouer dans");
    // Its place in this competition, not the general one, before any final gave points.
    const rank = main.getByRole("link", { name: /Pas encore classé/ });
    await expect(rank).toHaveAttribute("href", new RegExp(`competition=${tag}`));

    // Everything posed: « Voir mes pronos », the countdown on the next lock.
    predict(player.email, `${tag}-f-100m-1`);
    await page.reload();
    await expect(main.getByRole("link", { name: "Voir mes pronos" })).toBeVisible();
    await expect(main.getByRole("link", { name: "Composer mon podium" })).toHaveCount(0);
    await expect(page.getByTestId("track-countdown")).toContainText("Prochaine fermeture dans");
  } finally {
    sql(`delete from competitions where slug = '${tag}'`);
  }
});
