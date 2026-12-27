import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

const GAME = "game = 'predictions' and kind = 'cocorico'";

// #1312: the admin turns one joker on, sees what it changes, and undoes it in one tap. No league
// changes; the creators choose. The joker is left as this test found it.
test("an admin turns a joker on, undoes it, and reads its page", async ({ page }) => {
  const admin = newPlayer("jokerboard");
  await page.goto("/connexion");
  await signUp(page, admin);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
  );
  await passSecondFactor(page);
  const active = sql(`select active from jokers where ${GAME}`);
  const activatedAt = sql(`select activated_at from jokers where ${GAME}`);
  const leagues = () => sql("select count(*) from league_jokers where kind = 'cocorico'");
  try {
    sql(`update jokers set active = false where ${GAME}`);
    const before = leagues();
    await page.goto("/admin/jokers");
    const board = page.getByRole("tabpanel", { name: "Pronos" });
    await board.getByRole("button", { name: "Activer Cocorico" }).click();
    const sheet = page.getByRole("dialog", { name: "Activer Cocorico ?" });
    await expect(sheet).toContainText("Il rejoint les cartes au choix des nouvelles ligues.");
    await sheet.getByRole("button", { name: "Activer Cocorico" }).click();

    await expect(
      board.getByRole("status").filter({ hasText: "Cocorico est au choix." }),
    ).toBeVisible();
    await expect(board.getByRole("link", { name: /^Cocorico/ })).toBeVisible();
    expect(sql(`select active from jokers where ${GAME}`)).toBe("t");
    expect(leagues()).toBe(before);

    await board.getByRole("button", { name: "Annuler l'activation" }).click();
    await expect(
      board.getByRole("status").filter({ hasText: "Cocorico n'est plus au choix." }),
    ).toBeVisible();
    await expect(board.getByRole("button", { name: "Activer Cocorico" })).toBeVisible();
    expect(sql(`select active from jokers where ${GAME}`)).toBe("f");

    // The page of a joker, from the grid, and back to the list of its game.
    await page.getByRole("tab", { name: "Manager" }).click();
    const manager = page.getByRole("tabpanel", { name: "Manager" });
    await manager.getByRole("link", { name: /^Capitaine/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Capitaine" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Chiffres de la saison" })).toBeVisible();
    await page.getByRole("link", { name: "‹ Jokers" }).click();
    await expect(manager.getByRole("link", { name: /^Capitaine/ })).toBeVisible();
  } finally {
    // The stamp « Nouveau » is set by the update of `active`: put back afterwards.
    sql(`update jokers set active = ${active === "t"} where ${GAME}`);
    sql(
      `update jokers set activated_at = ${activatedAt ? `'${activatedAt}'` : "null"} where ${GAME}`,
    );
  }
});
