import { messages } from "../src/app/messages.fr";
import { competitionDay } from "../src/domain/competition";
import { STORY_MIN_PREDICTIONS } from "../src/domain/evening-story";
import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { deleteCompetition } from "./competitions";
import { expect, test } from "./fixtures";
import { newPlayer, newSignedInPlayer, signUp } from "./players";
import { removeStoryEvening, storyEvening } from "./stories";

test("the story images of an evening are drawn for an admin only (#2620)", async ({ page }) => {
  // A competition of its own: one final still open, with just enough predictions for the evening.
  const tag = `e2e-stories-${Date.now() % 1000000}`;
  const startsAt = new Date(Date.now() + 60 * 60_000);
  storyEvening(tag, { startsAt, lockAt: startsAt, players: STORY_MIN_PREDICTIONS });
  const address = (visual: string) =>
    `/admin/stories/${visual}?competition=${tag}&jour=${competitionDay(startsAt.toISOString())}`;
  const answer = async (visual: string) => {
    const response = await page.request.get(address(visual));
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    return response;
  };

  try {
    // Not one image for a visitor, a player, or an admin without their second factor.
    expect((await answer("bilan")).status()).toBe(404);
    const player = newPlayer("stories");
    await page.goto("/profil");
    await signUp(page, player);
    await page.waitForURL(/\/profil$/);
    expect((await answer("bilan")).status()).toBe(404);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    expect((await answer("bilan")).status()).toBe(404);
    await passSecondFactor(page);

    // Before the lock, the answer holds no figure.
    for (const visual of ["pronos", "podium", "defi", "bilan"]) {
      const response = await answer(visual);
      expect(response.status()).toBe(404);
      expect((await response.body()).length).toBe(0);
    }

    // Once every final of the evening is over, its figures are drawn.
    sql(`update events set lock_at = now() - interval '1 minute', status = 'finished'
      where slug = '${tag}-100m'`);
    const image = await answer("bilan");
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toBe("image/png");
    const png = await image.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);

    // One prediction short of the minimum, the recap waits (#2904).
    sql(`delete from predictions where user_id =
      (select id from auth.users where email = '${tag}-1@players.example')`);
    expect((await answer("bilan")).status()).toBe(404);
  } finally {
    removeStoryEvening(tag);
  }
});

test("the « Stories » page shares the images of an evening opened from « Soirées » (#2618)", async ({
  page,
}) => {
  const tag = `e2e-storypage-${Date.now() % 1000000}`;
  const name = `Test stories ${tag}`;
  // Two finals still open, in three days: enough predictions for the evening, not for a final.
  const opening = new Date(Date.now() + 3 * 86_400_000);
  const each = Math.ceil(STORY_MIN_PREDICTIONS / 2);
  storyEvening(tag, { startsAt: opening, lockAt: opening, players: each, finals: 2 });
  const address = (startsAt: Date) =>
    `/admin/stories?competition=${tag}&jour=${competitionDay(startsAt.toISOString())}`;
  const heading = (title: string) => page.getByRole("heading", { level: 1, name: title });

  try {
    // A player does not find the page.
    const player = newPlayer("storypage");
    await page.goto("/profil");
    await signUp(page, player);
    await page.waitForURL(/\/profil$/);
    expect((await page.goto(address(opening)))?.status()).toBe(404);
    await expect(heading("Stories")).toHaveCount(0);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    await passSecondFactor(page);

    // Before the lock: nothing to share.
    await page.goto(address(opening));
    await expect(heading("Stories")).toBeVisible();
    await expect(page.getByText("Rien à publier avant le verrou des pronos")).toBeVisible();
    await expect(page.getByRole("button", { name: /Partager/ })).toHaveCount(0);

    // Once the finals are over, the evening of « Soirées » leads to its images.
    const run = new Date(Date.now() - 60_000);
    sql(`update events set starts_at = '${run.toISOString()}', lock_at = '${run.toISOString()}',
           status = 'finished' where slug like '${tag}-%'`);
    // Without a native share, the images are downloaded.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true });
    });
    await page.goto("/admin?onglet=terminees");
    await page.getByRole("region", { name }).getByRole("link", { name: "Stories" }).click();
    await expect(heading("Stories")).toBeVisible();
    // Under the minimum of predictions on each final, only the recap is ready.
    await expect(
      page.getByText(messages.adminStories.tooFew(each, STORY_MIN_PREDICTIONS)).first(),
    ).toBeVisible();
    const all = page.waitForEvent("download");
    await page.getByRole("button", { name: "Partager le visuel prêt" }).click();
    expect((await all).suggestedFilename()).toMatch(/-bilan\.png$/);

    await page.getByRole("link", { name: "Ouvrir : La soirée en chiffres" }).click();
    await expect(heading("La soirée en chiffres")).toBeVisible();
    const one = page.waitForEvent("download");
    await page.getByRole("button", { name: "Télécharger" }).click();
    expect((await one).suggestedFilename()).toMatch(/-bilan\.png$/);
    await page.getByRole("link", { name: "‹ Stories" }).click();
    await expect(heading("Stories")).toBeVisible();
  } finally {
    removeStoryEvening(tag);
  }
});

test("an evening of a draft competition is not offered for stories (#2901)", async ({ page }) => {
  const tag = `e2e-storydraft-${Date.now() % 1000000}`;
  const startsAt = new Date(Date.now() - 60_000);
  const day = competitionDay(startsAt.toISOString());
  // The same evening twice: a published competition and a draft, each with its final.
  const [open, draft] = [`${tag}-open`, `${tag}-draft`];
  for (const [slug, isDraft] of [
    [open, false],
    [draft, true],
  ] as const) {
    sql(`with c as (
        insert into competitions (slug, name, starts_on, ends_on, is_draft)
        values ('${slug}', 'Test ${slug}', current_date - 1, current_date + 1, ${isDraft})
        returning id
      )
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, status)
      select id, '${slug}-100m', '100 m', 'F', '${startsAt.toISOString()}',
             '${startsAt.toISOString()}', 'finished'
      from c`);
  }

  try {
    const player = await newSignedInPlayer(page, "storydraft");
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    await passSecondFactor(page);

    // « Soirées » lists both, and leads to the images of the published one only.
    await page.goto("/admin?onglet=terminees");
    const evening = (slug: string) => page.getByRole("region", { name: `Test ${slug}` });
    const link = { name: messages.adminStories.title };
    await expect(evening(open).getByRole("link", link)).toBeVisible();
    await expect(evening(draft)).toBeVisible();
    await expect(evening(draft).getByRole("link", link)).toHaveCount(0);

    // The address of the draft says so, and offers the other evenings.
    await page.goto(`/admin/stories?competition=${draft}&jour=${day}`);
    await expect(page.getByText(messages.errors.STORY_EVENING_UNKNOWN)).toBeVisible();
    const choice = page.getByLabel(messages.adminStories.evening, { exact: true });
    await expect(choice.locator("option", { hasText: `Test ${draft}` })).toHaveCount(0);
    await choice.selectOption(`${open} ${day}`);
    await page.waitForURL(new RegExp(`competition=${open}&`));
    // Its images are listed; without a prediction, the recap waits (#2904).
    await expect(
      page.getByText(messages.adminStories.tooFewOnEvening(0, STORY_MIN_PREDICTIONS)),
    ).toBeVisible();
  } finally {
    deleteCompetition(open);
    deleteCompetition(draft);
  }
});

test("the programme of a competition leads to the stories of each day with a final (#2917)", async ({
  page,
}) => {
  const tag = `e2e-storyfile-${Date.now() % 1000000}`;
  const name = `Test stories ${tag}`;
  const draft = `${tag}-draft`;
  // Noon UTC, so many days ago: the same day in Paris, winter or summer.
  const noon = (daysAgo: number, hour = 12) => {
    const date = new Date(Date.now() - daysAgo * 86_400_000);
    date.setUTCHours(hour, 0, 0, 0);
    return date;
  };
  // Ten days ago, past what « Soirées » lists: a final at noon and one at 2 am the next night (1 am
  // UTC), the same evening. Eight days ago, only a cancelled final; six days ago, only a heat.
  const old = noon(10);
  const events = [
    { slug: "100m", at: old, round: "final", cancelled: false },
    { slug: "200m", at: noon(9, 1), round: "final", cancelled: false },
    { slug: "400m", at: noon(8), round: "final", cancelled: true },
    { slug: "800m", at: noon(6), round: "series", cancelled: false },
  ];
  // The published one has its 100 m with enough predictions for the recap to be ready (#2904),
  // made while it was still open.
  const soon = new Date(Date.now() + 60 * 60_000);
  storyEvening(tag, { startsAt: soon, lockAt: soon, players: STORY_MIN_PREDICTIONS });
  sql(`update events set starts_at = '${old.toISOString()}', lock_at = '${old.toISOString()}',
         status = 'finished' where slug = '${tag}-100m'`);
  sql(`update competitions set starts_on = current_date - 11, ends_on = current_date
       where slug = '${tag}'`);
  sql(`insert into competitions (slug, name, starts_on, ends_on, is_draft)
    values ('${draft}', 'Test stories ${draft}', current_date - 11, current_date, true)`);
  for (const [slug, missing] of [
    [tag, events.slice(1)],
    [draft, events],
  ] as const) {
    for (const e of missing) {
      const at = e.at.toISOString();
      sql(`insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at,
                               status, cancelled_at, cancel_reason)
        select id, '${slug}-${e.slug}', '${e.slug.replace("m", " m")}', 'F', '${e.round}', '${at}',
               '${at}', 'finished', ${e.cancelled ? "now(), 'weather'" : "null, null"}
        from competitions where slug = '${slug}'`);
    }
  }
  const back = page.getByRole("link", { name: `‹ ${messages.adminStories.backToCompetition}` });
  const link = page.getByRole("link", { name: messages.adminStories.title, exact: true });

  try {
    const player = await newSignedInPlayer(page, "storyfile");
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    await passSecondFactor(page);

    // A draft has no link.
    await page.goto(`/admin/competitions/${draft}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(draft);
    await expect(link).toHaveCount(0);

    // The final after midnight has its true date, in the programme and on its page (#3054).
    const nightDay = noon(9).toLocaleDateString("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "Europe/Paris",
    });
    await page.goto(`/admin/competitions/${tag}`);
    await expect(
      page
        .getByRole("region", { name: "épreuves" })
        .getByRole("group")
        .filter({ hasText: new RegExp(nightDay, "i") }),
    ).toContainText(/200\sm femmes/);
    await page.goto(`/admin/${tag}-200m`);
    await expect(page.getByText(new RegExp(`^${nightDay} 0[23]:00`, "i"))).toBeVisible();

    // One link for three days: the evening of the two finals.
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(`/admin/competitions/${tag}`);
    await expect(link).toHaveCount(1);
    const box = (await link.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    await link.click();
    await page.waitForURL(
      new RegExp(`competition=${tag}&jour=${competitionDay(old.toISOString())}`),
    );
    const choice = page.getByLabel(messages.adminStories.evening, { exact: true });
    await expect(choice.locator("option:checked")).toContainText(name);

    // « Retour » goes back to the competition, from an opened image too.
    await page.getByRole("link", { name: "Ouvrir : La soirée en chiffres" }).click();
    await page.getByRole("link", { name: "‹ Stories" }).click();
    await back.click();
    await page.waitForURL(new RegExp(`/admin/competitions/${tag}$`));
  } finally {
    removeStoryEvening(tag);
    deleteCompetition(draft);
  }
});
