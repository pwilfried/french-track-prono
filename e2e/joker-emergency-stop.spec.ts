import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { comingCompetition, deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

const SPY = "game = 'predictions' and kind = 'spy'";

// #2378: the admin stops a joker of the public set everywhere, changes their mind once, then lets it
// go; a public league is still created, with the cards left. The joker is left as this test found it.
test("an admin stops a joker everywhere, a public league is still created, the joker comes back", async ({
  page,
}) => {
  // The 10 seconds of the database go by for real.
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  const admin = newPlayer("jokerstop");
  const competition = comingCompetition(`e2e-jokerstop-${Date.now() % 1000000}`);
  const active = sql(`select active from jokers where ${SPY}`);
  const activatedAt = sql(`select activated_at from jokers where ${SPY}`);
  await page.goto("/connexion");
  await signUp(page, admin);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
  );
  await passSecondFactor(page);

  try {
    sql(`update jokers set active = true where ${SPY}`);
    await page.goto("/admin/jokers/pronos/spy");
    const panel = page.getByRole("region", { name: "Couper partout" });
    await expect(
      panel.getByRole("button", { name: "Choisis un motif pour couper" }),
    ).toBeDisabled();

    // Cancelled in time.
    await panel.getByRole("button", { name: "Trop fort" }).click();
    await panel.getByRole("button", { name: "Couper Espion partout" }).click();
    await panel.getByRole("button", { name: "Annuler la coupure" }).click();
    await expect(panel.getByRole("status")).toHaveText(
      "Coupure annulée : Espion reste dans ses ligues.",
    );
    expect(sql(`select active from jokers where ${SPY}`)).toBe("t");

    // Stopped, at the end of the 10 seconds.
    await panel.getByRole("button", { name: "Bug dans le calcul" }).click();
    await panel.getByRole("button", { name: "Couper Espion partout" }).click();
    await expect(
      panel.getByRole("status").filter({ hasText: "Coupure dans quelques secondes" }),
    ).toBeVisible();
    await expect(
      panel.getByRole("status").filter({ hasText: "Espion coupé partout." }),
    ).toBeVisible({ timeout: 30_000 });
    expect(sql(`select active from jokers where ${SPY}`)).toBe("f");

    // The rules no longer explain it.
    await page.goto("/regles");
    await page.getByText("Les jokers de ligue", { exact: true }).click();
    await expect(page.getByText("Filet :")).toBeVisible();
    await expect(page.getByText("Espion :")).toHaveCount(0);

    // A public league is created with the three cards left of its set.
    await page.goto(`/ligues/creer?competition=${competition}`);
    await page.getByLabel("Nom de la ligue").fill("Publique E2E");
    const jokers = page.getByRole("region", { name: "Les jokers de la ligue" });
    // A private one lacks a card of « Classique »: the button says so.
    await expect(page.getByRole("button", { name: "Choisis encore 1 carte" })).toBeDisabled();
    await expect(jokers.getByRole("checkbox", { name: /Espion/ })).toHaveCount(0);
    await page.getByRole("switch", { name: /Ligue publique/ }).click();
    await expect(
      jokers.getByRole("list", { name: "Les cartes choisies" }).getByRole("listitem"),
    ).toHaveCount(3);
    await page.getByRole("button", { name: "Créer la ligue" }).click();
    await expect(page.getByText("Ligue créée", { exact: true })).toBeVisible();

    // The history says why, and the joker goes back to its leagues.
    await page.goto("/admin/historique");
    await expect(
      page.getByRole("listitem").filter({ hasText: "Joker coupé partout" }).first(),
    ).toContainText("motif : bug dans le calcul");
    await page.goto("/admin/jokers");
    await page.getByRole("link", { name: "Voir Espion" }).click();
    await panel.getByRole("button", { name: "Le remettre dans toutes les ligues" }).click();
    await expect(panel.getByRole("status")).toHaveText("Espion est de retour dans ses ligues.");
    expect(sql(`select active from jokers where ${SPY}`)).toBe("t");
    expect(sql(`select activated_at from jokers where ${SPY}`)).toBe(activatedAt);
  } finally {
    // Its announcement first: the stop only points at it.
    sql(`delete from announcements where kind = 'joker' and id in (
      select announcement_id from joker_cuts where ${SPY})`);
    sql(`delete from joker_cuts where ${SPY}`);
    // The stamp « Nouveau » is set by the update of `active`: put back afterwards.
    sql(`update jokers set active = ${active === "t"} where ${SPY}`);
    sql(
      `update jokers set activated_at = ${activatedAt ? `'${activatedAt}'` : "null"} where ${SPY}`,
    );
    sql(`delete from leagues where name = 'Publique E2E'
      and owner_id = (select id from auth.users where email = '${admin.email}')`);
    deleteCompetition(competition);
  }
});
