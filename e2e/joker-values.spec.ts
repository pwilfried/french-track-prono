import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("an admin sets the value of a joker, the rules show it, and one tap puts it back", async ({
  page,
}) => {
  const admin = newPlayer("jokervalue");
  await page.goto("/connexion");
  await signUp(page, admin);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
  );
  await passSecondFactor(page);
  const reset = () => sql("update scoring_rules set value = 2 where key = 'joker_outsider'");
  reset();
  try {
    await page.goto("/admin/jokers");
    const outsider = page.getByRole("group", { name: "Valeur du joker Outsider" });
    await expect(outsider).toContainText("La carte dit « Cote d'un autre athlète ×2 »");
    await outsider.getByRole("button", { name: "Monter la valeur de Outsider" }).click();
    await expect(outsider).toContainText("Avant ×2.");
    await expect(outsider).toContainText("×2,5");
    await outsider.getByRole("button", { name: /^Enregistrer/ }).click();
    await expect(outsider.getByRole("status")).toContainText("Enregistré : ×2,5.");

    // The rules show the value in force.
    await page.goto("/regles");
    await expect(page.locator("#main")).toContainText(
      "Les points de cote de « Autre athlète » ×2,5",
    );

    await page.goto("/admin/jokers");
    await outsider.getByRole("button", { name: "Monter la valeur de Outsider" }).click();
    // The bound: ×3 at most.
    await expect(
      outsider.getByRole("button", { name: "Monter la valeur de Outsider" }),
    ).toBeDisabled();
    await outsider.getByRole("button", { name: /^Enregistrer/ }).click();
    await outsider.getByRole("button", { name: "Annuler" }).click();
    await expect(outsider).toContainText("La carte dit « Cote d'un autre athlète ×2,5 »");
    expect(sql("select value from scoring_rules where key = 'joker_outsider'")).toBe("2.5");
  } finally {
    reset();
  }
});
