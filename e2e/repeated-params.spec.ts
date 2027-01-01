import { expect } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { mainOf } from "./fixtures";
import { passSecondFactor } from "./admin";
import { comingCompetition, deleteCompetition } from "./competitions";
import { skipFirstMercatoGuide } from "./first-mercato";
import { chooseSeason, createLeague, test } from "./manager-season";
import { newPlayer, signUp } from "./players";

// An address written by hand may give a parameter twice (`?q=a&q=b`, #2892).
test("a page still shows when its address gives a parameter twice", async ({ page, season }) => {
  const slug = `test-repeated-${Date.now().toString(36)}`;
  await skipFirstMercatoGuide(page);
  const admin = newPlayer("repeated");
  await page.goto("/manager/creer");
  await signUp(page, admin);
  await page.waitForURL(/\/manager\/creer$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  try {
    await page.goto("/manager/creer");
    await page.getByLabel("Nom de la ligue").fill(`Doublon ${slug.slice(-6)}`);
    await chooseSeason(page, season);
    await createLeague(page);
    comingCompetition(slug);

    const catalogue = `${new URL(page.url()).pathname}/catalogue`;
    await page.goto(`${catalogue}?q=a&q=b`);
    await expect(page.getByLabel("Rechercher un athlète")).toHaveValue("");
    await page.goto(`${catalogue}?brouillon=valide&ecartes=a&ecartes=b`);
    await expect(page.getByLabel("Rechercher un athlète")).toBeVisible();

    await page.goto("/admin/athletes?q=a&q=b&pays=a&pays=b&pasdoublon=a&pasdoublon=b");
    await expect(mainOf(page).getByRole("searchbox")).toHaveValue("");
    await page.goto("/admin/athletes/a-traiter?passes=a&passes=b");
    await expect(page.getByRole("progressbar", { name: "À traiter" })).toBeVisible();

    await page.goto("/admin/competitions?q=a&q=b");
    await expect(mainOf(page).getByRole("searchbox")).toHaveValue("");
    const file = `/admin/competitions/${slug}`;
    await page.goto(`${file}?q=a&q=b&programme=1&programme=2`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Test ${slug}`);
    await page.goto(`${file}?onglet=engages&rech=a&rech=b`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Test ${slug}`);
  } finally {
    deleteCompetition(slug);
  }
});
