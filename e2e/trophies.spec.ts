import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { openAdminSection, passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("an admin sets the FrenchTrack account and draws the trophies; a player sees them on the shelf of their season", async ({
  page,
}) => {
  // Long on the slow shared pre-production (#1529): the draw and the profile take their time.
  test.setTimeout(240_000);
  // The account of the Témoin d'or is shared with the other tests and pre-production: put back.
  const [witness, waiting, from] = sql(
    "select concat_ws('|', coalesce(witness_id::text, 'null'), coalesce(pending_witness_id::text, 'null'), coalesce(pending_from::text, 'null')) from trophy_settings",
  ).split("|");
  const restore = (id: string) => (id === "null" ? "null" : `'${id}'`);
  // No account yet: the first pick is saved at once, not kept for the next season (#1315).
  sql(
    "update trophy_settings set witness_id = null, pending_witness_id = null, pending_from = null",
  );
  const player = newPlayer("vitrine");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);

  // No trophy and no computed event yet: no empty showcase on a new profile (#799). Exact name:
  // the pseudo of the player ("E2E vitrine…") also names a region of the page.
  const showcase = page.getByRole("region", { name: "Vitrine", exact: true });
  await expect(showcase).toHaveCount(0);

  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);
  try {
    await page.goto("/admin/tableau-de-bord");
    await openAdminSection(page, "Récompenses");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Récompenses");

    // The witness is picked among the team (the player is an admin here), on its own page.
    await page.getByRole("link", { name: /Témoin d'or/ }).click();
    await page.getByLabel("Compte de l'équipe").selectOption({ label: player.pseudo });
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.locator("main").getByRole("status")).toHaveText(
      "Compte de référence enregistré, noté dans l'Historique.",
    );
    await page
      .getByRole("link", { name: /Récompenses/ })
      .first()
      .click();
    await page.getByRole("link", { name: /Trophées/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Trophées");
    await expect(
      page.getByRole("region", { name: /Dernière attribution automatique/ }),
    ).toBeVisible();
    // The roll is filtered by season and league with two selectors, not chips.
    const filter = page.getByRole("form", { name: "Filtrer le palmarès" });
    await expect(filter.getByLabel("Saison")).toBeVisible();
    await expect(filter.getByLabel("Ligue")).toHaveValue("");

    // Drawing the trophies says how many the season has, in its own section (it comes first,
    // above the FrenchTrack account and its own status).
    const award = page.getByRole("region", { name: "Attribuer", exact: true });
    await award.getByRole("button", { name: "Attribuer les trophées" }).click();
    await expect(award.getByRole("status")).toContainText(
      /Saison \d{4}-\d{2} : \d+ trophées? attribués?/,
    );
  } finally {
    sql(
      `update trophy_settings set witness_id = ${restore(witness)}, pending_witness_id = ${restore(waiting)}, pending_from = ${from}`,
    );
    sql(
      `update profiles set is_admin = false where id = (select id from auth.users where email = '${player.email}')`,
    );
  }

  // Two trophies of a season of their own (2098-99: no draw replaces them during the test).
  const userId = sql(`select id from auth.users where email = '${player.email}'`);
  sql(`insert into trophies (user_id, season, kind, metal, league_id, league_name, animal) values
    ('${userId}', 2099, 'league', 'gold', gen_random_uuid(), 'Ligue des lanceurs', 'ours'),
    ('${userId}', 2099, 'chrono', null, gen_random_uuid(), 'Ligue des lanceurs', null)`);
  await page.goto("/profil?vue=vitrine", { waitUntil: "domcontentloaded" });
  const shelf = showcase.getByRole("group", { name: /Saison 2098-99/ });
  await expect(shelf).toContainText("2 trophées");
  // Drawn statuettes (#856): the bear of the league, the stopwatch; the feats not won yet keep
  // their dashed slot on the latest shelf, with what it takes.
  await expect(shelf.getByRole("listitem")).toHaveText([
    /Ours d'or\s*Ligue des lanceurs/,
    /Chrono figé\s*Ligue des lanceurs/,
    /Laurier\s*À gagner\s*Finis dans le top 10/,
    /Record de ligue\s*À gagner/,
    /Témoin d'or\s*À gagner/,
  ]);
  await expect(shelf.locator('li[data-kind="league"][data-metal="gold"]')).toBeVisible();
  await expect(shelf.locator('li[data-kind="chrono"][data-metal="gold"]')).toBeVisible();
  await expect(shelf.locator('li[data-metal="empty"]')).toHaveCount(3);
  // The shelf fits the phone screen: nothing wider than the page.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
});
