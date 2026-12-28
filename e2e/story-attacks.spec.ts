import type { Page } from "@playwright/test";

import { competitionDay } from "../src/domain/competition";
import { STORY_MIN_PREDICTIONS, STORY_VISUALS } from "../src/domain/evening-story";
import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { deleteCompetition } from "./competitions";
import { expect, test } from "./fixtures";
import { newSignedInPlayer } from "./players";

// Break-check of v0.76 (#2621): the address of a story image is typed by hand, to read the trend of
// a final before its lock, by its id, another day or another competition.

/**
 * A competition with one final this evening, predicted by as many players as an image needs. Their
 * addresses are not on example.test, whose accounts do not count.
 */
function predictedFinal(tag: string, startsAt: Date, lockAt: Date): string {
  return sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test ${tag}', current_date - 1, current_date + 1) returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${tag}-100m', '100 m', 'F', '${startsAt.toISOString()}', '${lockAt.toISOString()}'
      from c returning id, competition_id
    ), a as (
      insert into athletes (slug, name, country_code, gender)
      select '${tag}-' || n, 'Inventée ' || n, 'FRA', 'F' from generate_series(1, 3) n
      returning id, slug
    ), en as (
      insert into entries (event_id, athlete_id) select e.id, a.id from e, a
    ), u as (
      insert into auth.users (id, email)
      select gen_random_uuid(), '${tag}-' || n || '@players.example'
      from generate_series(1, ${STORY_MIN_PREDICTIONS}) n returning id, email
    ), p as (
      insert into profiles (id, pseudo, age_confirmed_at)
      select id, left(split_part(email, '@', 1), 24), now() from u returning id
    )
    select id from e`);
}

/** Their predictions, once the rows above are there. */
function predict(tag: string) {
  sql(`insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
    select u.id, e.id, e.competition_id, a1.id, a2.id, a3.id
    from auth.users u, events e, athletes a1, athletes a2, athletes a3
    where u.email like '${tag}-%@players.example' and e.slug = '${tag}-100m'
      and a1.slug = '${tag}-1' and a2.slug = '${tag}-2' and a3.slug = '${tag}-3'`);
}

function removeAll(tag: string) {
  deleteCompetition(tag);
  sql(`delete from auth.users where email like '${tag}-%@players.example'`);
  sql(`delete from athletes where slug like '${tag}-%'`);
}

async function ask(page: Page, visual: string, query: Record<string, string> | string) {
  const response = await page.request.get(
    `/admin/stories/${visual}?${typeof query === "string" ? query : new URLSearchParams(query)}`,
  );
  return { status: response.status(), size: (await response.body()).length };
}
const NOTHING = { status: 404, size: 0 };

test("no address gives the trend of a final before its lock, nor to a player after it", async ({
  page,
}) => {
  const tag = `e2e-storyattack-${Date.now() % 1000000}`;
  const startsAt = new Date(Date.now() + 60 * 60_000);
  const day = competitionDay(startsAt.toISOString());
  const nextDay = competitionDay(new Date(startsAt.getTime() + 86_400_000).toISOString());
  try {
    const finale = predictedFinal(tag, startsAt, startsAt);
    predict(tag);
    const player = await newSignedInPlayer(page, "storyattack");
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    await passSecondFactor(page);

    // Enough predictions, but still open: nothing, whatever the admin types.
    for (const visual of STORY_VISUALS) {
      expect(await ask(page, visual, { competition: tag, jour: day, finale })).toEqual(NOTHING);
      expect(await ask(page, visual, { competition: tag, jour: nextDay, finale })).toEqual(NOTHING);
    }
    for (const query of [
      `jour=${day}&finale=${finale}`,
      `competition=${tag}&finale=${finale}`,
      `competition=${tag}&jour=2031-02-31&finale=${finale}`,
      `competition=${tag}&jour=infinity&finale=${finale}`,
      `competition=${tag}&jour=${day}%20or%201=1&finale=${finale}`,
      `competition=%25&jour=${day}&finale=${finale}`,
      `competition=${"a".repeat(2000)}&jour=${day}&finale=${finale}`,
    ]) {
      expect(await ask(page, "pronos", query), query.slice(0, 80)).toEqual(NOTHING);
    }
    expect(await ask(page, "tendance", { competition: tag, jour: day })).toEqual(NOTHING);
    // The page itself says nothing of the trend, and survives a parameter written twice.
    await page.goto(`/admin/stories?competition=${tag}&jour=${day}&visuel=pronos&finale=${finale}`);
    await expect(page.getByText("Rien à publier avant le verrou des pronos")).toBeVisible();
    await expect(page.getByText(/Inventée/)).toHaveCount(0);
    for (const query of [
      `competition=${tag}&competition=${tag}&jour=${day}`,
      `competition=${tag}&jour=${day}&jour=${day}`,
      `competition=${tag}&jour=${day}&visuel=pronos&visuel=bilan&finale=a&finale=b`,
      `competition=%00&jour=${day}`,
    ]) {
      const response = await page.goto(`/admin/stories?${query}`);
      expect(response?.status(), query).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: "Stories" })).toBeVisible();
    }

    // Locked: the trend is drawn for the admin, not from another evening, and many times at once.
    sql(`update events set lock_at = now() - interval '1 minute' where id = '${finale}'`);
    const locked = { competition: tag, jour: day, finale };
    expect((await ask(page, "pronos", locked)).status).toBe(200);
    expect(await ask(page, "pronos", { ...locked, jour: nextDay })).toEqual(NOTHING);
    expect(await ask(page, "podium", locked)).toEqual(NOTHING);
    const burst = await Promise.all(Array.from({ length: 12 }, () => ask(page, "pronos", locked)));
    expect(burst.map((answer) => answer.status)).toEqual(burst.map(() => 200));

    // The same session, no longer an admin: as many refusals as requests, without an image.
    sql(
      `update profiles set is_admin = false where id = (select id from auth.users where email = '${player.email}')`,
    );
    const refused = await Promise.all(
      Array.from({ length: 12 }, () => ask(page, "pronos", locked)),
    );
    expect(refused).toEqual(refused.map(() => NOTHING));
  } finally {
    removeAll(tag);
  }
});
