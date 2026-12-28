import type { Page } from "@playwright/test";

import { competitionDay } from "../src/domain/competition";
import { STORY_MIN_PREDICTIONS, STORY_VISUALS } from "../src/domain/evening-story";
import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { expect, test } from "./fixtures";
import { newSignedInPlayer } from "./players";
import { removeStoryEvening, storyEvening } from "./stories";

// Break-check of v0.76 (#2621): the address of a story image is typed by hand, to read the trend of
// a final before its lock, by its id, another day or another competition.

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
  const tag = `e2e-storyhack-${Date.now() % 1000000}`;
  const startsAt = new Date(Date.now() + 60 * 60_000);
  const day = competitionDay(startsAt.toISOString());
  const nextDay = competitionDay(new Date(startsAt.getTime() + 86_400_000).toISOString());
  try {
    storyEvening(tag, { startsAt, lockAt: startsAt, players: STORY_MIN_PREDICTIONS });
    const finale = sql(`select id from events where slug = '${tag}-100m'`);
    const player = await newSignedInPlayer(page, "storyhack");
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
    removeStoryEvening(tag);
  }
});
