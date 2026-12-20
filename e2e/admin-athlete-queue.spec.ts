import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("an admin treats two athlete cards in a row, then undoes the last one", async ({ page }) => {
  // A failed run leaves its athletes behind (pre-production is never reset, #819).
  sql(`delete from athletes where slug like 'file-e2e-%'`);
  const tag = `${Date.now() % 1000000}`;
  const names = [`Aaa File ${tag} Un`, `Aaa File ${tag} Deux`];
  for (const [i, name] of names.entries()) {
    sql(
      `insert into athletes (slug, name, country_code, gender) values ('file-e2e-${tag}-${i}', '${name}', 'FRA', 'F')`,
    );
  }
  // A main discipline and a record: the only gap left is the missing price.
  sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
       select id, '100 m', true from athletes where slug like 'file-e2e-${tag}-%'`);
  sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date)
       select id, '100 m', 'sb', '10.95', 10.95, current_date - 30 from athletes where slug like 'file-e2e-${tag}-%'`);
  const admin = newPlayer("file");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  const priceOf = (i: number) =>
    sql(`select manager_price from athletes where slug = 'file-e2e-${tag}-${i}'`).trim();
  // The card is a named region (its name is the athlete's), so it is found by name.
  const card = (i: number) => page.getByRole("region", { name: names[i]! });

  try {
    // The queue opens on our own card: the shared database holds other cards before ours.
    const open = (i: number) => page.goto(`/admin/athletes/a-traiter?athlete=file-e2e-${tag}-${i}`);
    await open(0);
    // Proves the page is the queue (not the login or 2FA page) before looking for the card.
    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(card(0)).toBeVisible();
    await card(0)
      .getByRole("button", { name: /^Mettre \d+ cr\./ })
      .click();
    await expect(page.getByRole("status")).toContainText("Prix enregistré.");
    await expect(card(0)).toBeHidden();
    expect(priceOf(0)).not.toBe("");

    await open(1);
    await expect(card(1)).toBeVisible();
    await card(1)
      .getByRole("button", { name: /^Mettre \d+ cr\./ })
      .click();
    await expect(page.getByRole("status")).toContainText("Prix enregistré.");
    expect(priceOf(1)).not.toBe("");

    // « Annuler » puts the last athlete back exactly as it was, without leaving the page.
    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(page.getByRole("status")).toContainText("Annulé.");
    expect(priceOf(1)).toBe("");
    expect(priceOf(0)).not.toBe("");
  } finally {
    sql(`delete from athletes where slug like 'file-e2e-${tag}-%'`);
  }
});
