import type { BrowserContext } from "@playwright/test";

import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

// The attacks of the chaotic player the app pushes back (#2367, docs/repetition/2367.md).

/** A competition of its own with one open 100 m and four athletes entered; returns its slug. */
function openFinal(): string {
  const slug = `e2e-chaos-${Date.now().toString(36)}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Test ${slug}', current_date + 5, current_date + 6) returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${slug}-100m', '100 m', 'F', now() + interval '5 days', now() + interval '5 days'
      from c returning id
    )
    insert into entries (event_id, athlete_id)
    select e.id, a.id from e, (select id from athletes where gender = 'F' order by name limit 4) a`);
  return slug;
}

const predictions = (email: string, slug: string) =>
  sql(`select count(*) from predictions p join auth.users u on u.id = p.user_id
       join events e on e.id = p.event_id
       where u.email = '${email}' and e.slug = '${slug}-100m'`);

/** The session cookie of the browser, in its chunks, and what it holds. */
async function readSession(context: BrowserContext) {
  const chunks = (await context.cookies())
    .filter((cookie) => /-auth-token(\.\d+)?$/.test(cookie.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  const value = chunks.map((cookie) => cookie.value).join("");
  expect(value).toMatch(/^base64-/);
  const session = JSON.parse(
    Buffer.from(value.slice("base64-".length), "base64url").toString(),
  ) as { expires_at: number };
  return { chunks, session };
}

/** Makes the session of the browser one whose access token ended hours ago, as after a night. */
async function letTheNightPass(context: BrowserContext) {
  const { chunks, session } = await readSession(context);
  session.expires_at = Math.floor(Date.now() / 1000) - 8 * 3600;
  const old = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  // Same number of characters (a time has ten digits either way): cut where it was cut.
  let from = 0;
  await context.addCookies(
    chunks.map((cookie) => {
      const part = old.slice(from, from + cookie.value.length);
      from += cookie.value.length;
      return { ...cookie, value: part };
    }),
  );
  expect(from).toBe(old.length);
}

test("a podium sent offline is said not saved and stays, then a double tap saves it once", async ({
  page,
  context,
}) => {
  const slug = openFinal();
  const player = newPlayer("offline");
  try {
    await page.goto(`/connexion?next=/epreuves/${slug}-100m`);
    await signUp(page, player);
    await page.waitForURL(new RegExp(`/epreuves/${slug}-100m$`));
    await page.reload();
    const athletes = page.locator("li > button[aria-pressed]");
    for (const index of [0, 1, 2]) await athletes.nth(index).click();
    const mark = page.getByRole("group", { name: "Tes perfs" }).getByRole("textbox").first();
    await mark.fill("10.95");

    await context.setOffline(true);
    const save = page.getByRole("button", { name: "Enregistrer mon podium" });
    await save.click();
    await expect(
      page
        .locator("main")
        .getByRole("alert")
        .filter({ hasText: "ton podium n'est pas enregistré" }),
    ).toBeVisible();
    await expect(mark).toHaveValue("10.95");
    expect(predictions(player.email, slug)).toBe("0");

    await context.setOffline(false);
    await save.dblclick();
    await expect(
      page.getByRole("status").filter({ hasText: "Podium enregistré" }).first(),
    ).toBeVisible();
    expect(predictions(player.email, slug)).toBe("1");
  } finally {
    deleteCompetition(slug);
  }
});

test("two tabs left open overnight both save when the player comes back", async ({
  page,
  context,
}) => {
  const slug = openFinal();
  const player = newPlayer("night");
  try {
    await page.goto(`/connexion?next=/epreuves/${slug}-100m`);
    await signUp(page, player);
    await page.waitForURL(new RegExp(`/epreuves/${slug}-100m$`));
    await page.reload();
    const athletes = page.locator("li > button[aria-pressed]");
    for (const index of [0, 1, 2]) await athletes.nth(index).click();
    const other = await context.newPage();
    await other.goto("/profil/modifier");
    const pseudo = `Nuit ${player.pseudo.slice(-10)}`;
    await other.getByLabel("Pseudo", { exact: true }).fill(pseudo);

    await letTheNightPass(context);
    await Promise.all([
      page.getByRole("button", { name: "Enregistrer mon podium" }).click(),
      other.getByRole("button", { name: "Enregistrer" }).click(),
    ]);

    await expect(
      page.getByRole("status").filter({ hasText: "Podium enregistré" }).first(),
    ).toBeVisible();
    await expect(
      other.getByRole("status").filter({ hasText: "Ton profil est à jour." }),
    ).toBeVisible();
    expect(predictions(player.email, slug)).toBe("1");
    // The session was really renewed, not used as it was.
    expect((await readSession(context)).session.expires_at).toBeGreaterThan(Date.now() / 1000);
  } finally {
    deleteCompetition(slug);
  }
});

test("a phone on the other side of the world reads the start in Paris time", async ({
  browser,
}) => {
  const slug = openFinal();
  // Paris time, in the first hour of a day: another day in Los Angeles.
  sql(`update events set starts_at = t.at, lock_at = t.at
       from (select (current_date + 5 + time '00:20') at time zone 'Europe/Paris' as at) t
       where slug = '${slug}-100m'`);
  const day = sql(`select extract(day from starts_at at time zone 'Europe/Paris')::int
                   from events where slug = '${slug}-100m'`);
  try {
    for (const timezoneId of ["Pacific/Auckland", "America/Los_Angeles"]) {
      const context = await browser.newContext({ timezoneId });
      const page = await context.newPage();
      await page.goto(`/epreuves/${slug}-100m`);
      const main = page.locator("main:not([aria-busy='true'])");
      await expect(main).toContainText("finale à 00:20");
      await expect(main).toContainText(new RegExp(`${day}(er)? [a-zéû.]+, finale à`));
      await context.close();
    }
  } finally {
    deleteCompetition(slug);
  }
});
