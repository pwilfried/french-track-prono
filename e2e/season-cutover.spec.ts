import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { openAdminSection, passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("an admin moves the start of the season after a confirmation, written in the log", async ({
  page,
}) => {
  // One cutover for the whole game, shared with the other tests: moved by one day only (dates of
  // 1 October are rare in the tests), then put back.
  const player = newPlayer("saison");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);
  try {
    await page.goto("/admin/tableau-de-bord");
    await openAdminSection(page, "Récompenses");
    await page.getByRole("link", { name: /Trophées/ }).click();
    const section = page.getByRole("region", { name: "Début de saison" });
    await expect(section).toContainText(
      /Saison en cours : \d{4}-\d{2}, depuis le 1 octobre \d{4}\./,
    );

    await section.getByLabel("Jour").selectOption("2");
    await section.getByRole("button", { name: "Changer la date" }).click();

    // A real confirmation window: cancelling changes nothing.
    const dialog = page.getByRole("dialog", { name: "Changer le début de saison ?" });
    await expect(dialog).toContainText("Chaque saison commencera le 2 octobre.");
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    expect(sql("select cutover_day from season_settings")).toBe("1");

    await section.getByRole("button", { name: "Changer la date" }).click();
    await dialog.getByRole("button", { name: "Changer la date" }).click();
    await expect(section.getByRole("status")).toHaveText(
      "La saison commence désormais le 2 octobre.",
    );
    expect(sql("select cutover_day from season_settings")).toBe("2");

    await page.goto("/admin/historique");
    await expect(
      page.getByRole("list", { name: "Actions" }).getByRole("listitem").first(),
    ).toContainText("Début de saison modifié");
  } finally {
    sql("update season_settings set cutover_month = 10, cutover_day = 1 where id");
    sql(
      `update profiles set is_admin = false where id = (select id from auth.users where email = '${player.email}')`,
    );
  }
});
