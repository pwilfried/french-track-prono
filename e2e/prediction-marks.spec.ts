import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { joinLeagueFor, newPlayer, signUp, skipLeagueSheet } from "./players";

/** The first open final of the Ultimate Championship whose discipline matches. */
function openFinal(where: string) {
  return sql(
    `select e.slug from events e join competitions c on c.id = e.competition_id
     join disciplines d on d.name = e.discipline
     where c.slug = 'ultimate-championship-2026' and ${where} and e.round = 'final'
       and e.lock_at > now() + interval '5 minutes'
     order by e.starts_at limit 1`,
  );
}

test("a player predicts a podium with a mark for each of his three athletes", async ({ page }) => {
  // An open 400 m, flat or hurdles (run `npm run db:open-events` first): marks of 44 to 65 s.
  const slug = openFinal(`d.name in ('400 m', '400 m haies')`);
  expect(slug, "no open race: run npm run db:open-events").not.toBe("");
  const player = newPlayer("marks");

  await page.goto(`/epreuves/${slug}`);
  await page.locator("main").getByRole("link", { name: "Se connecter", exact: true }).click();
  await signUp(page, player);
  await page.waitForURL(new RegExp(`/epreuves/${slug}$`));
  joinLeagueFor(player.email, "ultimate-championship-2026");
  await page.reload();

  const athletes = page.locator("li > button[aria-pressed]");
  for (const index of [0, 1, 2]) await athletes.nth(index).click();
  const marks = page.getByRole("group", { name: "Tes perfs" }).getByRole("textbox");
  await expect(marks).toHaveCount(3);
  // The expected format is written once under the fields (#935).
  await expect(page.getByText("Format ss.cc, facultatif")).toHaveCount(1);
  // Each field is named after its athlete (#931).
  for (const index of [0, 1, 2]) {
    const name = await athletes.nth(index).locator("span.block.font-bold").textContent();
    await expect(marks.nth(index)).toHaveAccessibleName(name?.trim() ?? "");
  }

  // A mark that is not a time is refused.
  await marks.nth(0).fill("vite");
  await page.getByRole("button", { name: "Enregistrer mon podium" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("ne correspond pas");

  for (const [index, mark] of ["49.10", "49,35", "49.80"].entries()) {
    await marks.nth(index).fill(mark);
  }
  await page.getByRole("button", { name: "Enregistrer mon podium" }).click();
  await skipLeagueSheet(page);
  await expect(page.getByRole("status")).toContainText("Podium enregistré");

  await page.reload();
  await expect(marks.nth(1)).toHaveValue("49.35");
  expect(
    sql(`select m1 || ' ' || m2 || ' ' || m3 from predictions p join auth.users u on u.id = p.user_id
         where u.email = '${player.email}'`),
  ).toBe("49.10 49.35 49.80");
});

test("a 300-digit triple jump mark is refused next to its field, a plausible one saves", async ({
  page,
}) => {
  const slug = openFinal(`d.name = 'Triple saut'`);
  expect(slug, "no open triple jump: run npm run db:open-events").not.toBe("");
  const player = newPlayer("jump");

  await page.goto(`/epreuves/${slug}`);
  await page.locator("main").getByRole("link", { name: "Se connecter", exact: true }).click();
  await signUp(page, player);
  await page.waitForURL(new RegExp(`/epreuves/${slug}$`));
  joinLeagueFor(player.email, "ultimate-championship-2026");
  await page.reload();

  const athletes = page.locator("li > button[aria-pressed]");
  for (const index of [0, 1, 2]) await athletes.nth(index).click();
  const marks = page.getByRole("group", { name: "Tes perfs" }).getByRole("textbox");
  const first = marks.nth(0);
  await expect(first).toHaveAttribute("inputmode", "decimal");
  await expect(first).toHaveAccessibleDescription("Format m.cc, facultatif");

  // The field takes only a bounded number of characters, and an absurd mark is refused.
  await first.fill(`8${"0".repeat(297)}989`);
  expect((await first.inputValue()).length).toBeLessThanOrEqual(12);
  await page.getByRole("button", { name: "Enregistrer mon podium" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Entre 11,00 m et 19,00 m pour le triple saut",
  );
  await expect(page.getByText("Podium enregistré")).toHaveCount(0);
  // The podium is still there.
  await expect(page.locator('li > button[aria-pressed="true"]')).toHaveCount(3);
  expect(
    sql(`select count(*) from predictions p join auth.users u on u.id = p.user_id
         where u.email = '${player.email}'`),
  ).toBe("0");

  await first.fill("14,85");
  await page.getByRole("button", { name: "Enregistrer mon podium" }).click();
  await skipLeagueSheet(page);
  await expect(page.getByRole("status")).toContainText("Podium enregistré");
  expect(
    sql(`select m1 from predictions p join auth.users u on u.id = p.user_id
         where u.email = '${player.email}'`),
  ).toBe("14.85");
});

test("a 1500 m mark typed the French way saves in minutes, the format under the field", async ({
  page,
}) => {
  const slug = openFinal(`d.name = '1500 m'`);
  expect(slug, "no open 1500 m: run npm run db:open-events").not.toBe("");
  const player = newPlayer("mile");

  await page.goto(`/epreuves/${slug}`);
  await page.locator("main").getByRole("link", { name: "Se connecter", exact: true }).click();
  await signUp(page, player);
  await page.waitForURL(new RegExp(`/epreuves/${slug}$`));
  joinLeagueFor(player.email, "ultimate-championship-2026");
  await page.reload();

  const athletes = page.locator("li > button[aria-pressed]");
  for (const index of [0, 1, 2]) await athletes.nth(index).click();
  const marks = page.getByRole("group", { name: "Tes perfs" }).getByRole("textbox");
  await expect(marks.nth(0)).toHaveAccessibleDescription("Format m:ss.cc, facultatif");

  // #935: « 2:00 » is no 1500 m; « 4,02 » and « 3'58"50 » are.
  await marks.nth(0).fill("2:00");
  await page.getByRole("button", { name: "Enregistrer mon podium" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Entre 3:20 et 5:30 pour le 1500 m",
  );
  await marks.nth(0).fill("4,02");
  await marks.nth(1).fill(`3'58"50`);
  await page.getByRole("button", { name: "Enregistrer mon podium" }).click();
  await skipLeagueSheet(page);
  await expect(page.getByRole("status")).toContainText("Podium enregistré");
  expect(
    sql(`select m1 || ' ' || m2 from predictions p join auth.users u on u.id = p.user_id
         where u.email = '${player.email}'`),
  ).toBe("242.00 238.50");
});

test("a mark saved before new bounds does not block a change of podium (#2552)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-kept-${tag}`;
  const name = `Marques E2E ${tag}`;
  const player = newPlayer("kept");
  sql(`insert into disciplines (name, family, unit, lower_is_better, tolerance, mark_min, mark_max)
         values ('${name}', 'sprint', 'time', true, 0.05, 9, 14);
       insert into competitions (slug, name, starts_on, ends_on)
         values ('${slug}', 'Test marques ${tag}', current_date + 1, current_date + 2);
       insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
         select id, '${slug}', '${name}', 'F', now() + interval '1 day', now() + interval '1 day'
         from competitions where slug = '${slug}';
       insert into athletes (slug, name, country_code, gender)
         select '${slug}-' || n, 'Marque ${tag} ' || n, 'FRA', 'F' from generate_series(1, 4) n;
       insert into entries (event_id, athlete_id)
         select e.id, a.id from events e, athletes a
         where e.slug = '${slug}' and a.slug like '${slug}-%'`);
  try {
    await page.goto(`/epreuves/${slug}`);
    await page.locator("main").getByRole("link", { name: "Se connecter", exact: true }).click();
    await signUp(page, player);
    await page.waitForURL(new RegExp(`/epreuves/${slug}$`));
    // The podium 1, 2, 3 with 14 s for the first; then the bounds change.
    sql(`insert into predictions (user_id, event_id, p1, p2, p3, m1)
         select u.id, e.id, a1.id, a2.id, a3.id, 14
         from auth.users u, events e, athletes a1, athletes a2, athletes a3
         where u.email = '${player.email}' and e.slug = '${slug}'
           and a1.slug = '${slug}-1' and a2.slug = '${slug}-2' and a3.slug = '${slug}-3';
         update disciplines set mark_max = 13 where name = '${name}'`);
    await page.reload();

    const marks = page.getByRole("group", { name: "Tes perfs" });
    const kept = marks.getByRole("textbox", { name: `Marque ${tag} 1` });
    const save = page.getByRole("button", { name: "Enregistrer mon podium" });
    const refusal = page.locator("main").getByRole("alert").filter({ hasText: "Entre 9,00 s" });
    await expect(kept).toHaveValue("14.00");

    // Another mark out of the bounds is refused.
    await kept.fill("14.10");
    await save.click();
    await expect(refusal).toBeVisible();

    // The one on file is not: athlete 4 takes the place of athlete 3.
    await kept.fill("14.00");
    const athletes = page.locator("li > button[aria-pressed]");
    await athletes.filter({ hasText: `Marque ${tag} 3` }).click();
    await athletes.filter({ hasText: `Marque ${tag} 4` }).click();
    await save.click();
    await expect(page.getByRole("status").filter({ hasText: "Podium enregistré" })).toBeVisible();
    await expect(refusal).toHaveCount(0);
    expect(
      sql(`select a.slug || ' ' || p.m1 from predictions p join athletes a on a.id = p.p3
           join events e on e.id = p.event_id where e.slug = '${slug}'`),
    ).toBe(`${slug}-4 14.00`);
  } finally {
    sql(`delete from competitions where slug = '${slug}';
         delete from athletes where slug like '${slug}-%';
         delete from disciplines where name = '${name}'`);
  }
});
