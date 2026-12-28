import type { Page } from "@playwright/test";

import { messages } from "../src/app/messages.fr";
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

// Break-check of v0.76.1 (#2906): the link of a competition page (#2917) and its way back, typed by
// hand, by someone else, or used once the competition is a draft again (#2901).
test("the way back of the stories leads nowhere else, and a draft closes a page left open", async ({
  page,
}) => {
  const tag = `e2e-storyback-${Date.now() % 1000000}`;
  const soon = new Date(Date.now() + 60 * 60_000);
  storyEvening(tag, { startsAt: soon, lockAt: soon, players: STORY_MIN_PREDICTIONS });
  const run = new Date(Date.now() - 60_000).toISOString();
  sql(`update events set starts_at = '${run}', lock_at = '${run}', status = 'finished'
       where slug = '${tag}-100m'`);
  const evening = `competition=${tag}&jour=${competitionDay(run)}`;
  const file = `/admin/competitions/${tag}`;
  const text = messages.adminStories;
  const back = (label: string) => page.getByRole("link", { name: `‹ ${label}`, exact: true });

  try {
    const player = await newSignedInPlayer(page, "storyback");
    // A player finds neither the page of the competition nor the address of its link.
    for (const address of [file, `/admin/stories?${evening}&depuis=${tag}`]) {
      expect((await page.goto(address))?.status(), address).toBe(404);
    }
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    await passSecondFactor(page);

    // Anything but one competition address brings back to « Soirées ».
    for (const from of [
      "//evil.example",
      "https://evil.example",
      "javascript:alert(1)",
      "../../profil",
      `${tag}/../../../profil`,
      `${tag}?onglet=reglages`,
      `${tag}\n`,
      "a".repeat(201),
      "",
    ]) {
      await page.goto(`/admin/stories?${evening}&depuis=${encodeURIComponent(from)}`);
      await expect(back(text.back), from).toHaveAttribute("href", "/admin");
    }
    await page.goto(`/admin/stories?${evening}&depuis=${tag}&depuis=${tag}`);
    await expect(back(text.back)).toHaveAttribute("href", "/admin");

    // The page is open with an image ready when the competition is put back to draft.
    await page.goto(file);
    await page.getByRole("link", { name: text.title, exact: true }).click();
    const recap = page.getByRole("link", { name: "Ouvrir : La soirée en chiffres" });
    await expect(recap).toBeVisible();
    expect((await ask(page, "bilan", evening)).status).toBe(200);
    sql(`update competitions set is_draft = true where slug = '${tag}'`);
    expect(await ask(page, "bilan", evening)).toEqual(NOTHING);
    await recap.click();
    await expect(page.getByText(messages.errors.STORY_EVENING_UNKNOWN)).toBeVisible();
    // The way back still works, and the competition offers the link no more.
    await back(text.backToCompetition).click();
    await page.waitForURL(new RegExp(`${file}$`));
    await expect(page.getByRole("heading", { level: 1 })).toContainText(tag);
    // Read again: the browser may show the page as it was a moment ago.
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(tag);
    await expect(page.getByRole("link", { name: text.title, exact: true })).toHaveCount(0);
  } finally {
    removeStoryEvening(tag);
  }
});
