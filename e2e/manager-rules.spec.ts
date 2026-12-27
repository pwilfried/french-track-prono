import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { openAdminSection, passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin sets the French Track Manager rules and its eligible competitions", async ({
  page,
}) => {
  const rules = sql("select rules::text from manager_rules");
  const tag = `${Date.now() % 1000000}`;
  const meeting = `Meeting Manager ${tag}`;
  sql(`insert into competitions (slug, name, starts_on, ends_on)
       values ('manager-${tag}', '${meeting}', current_date + 30, current_date + 30)`);
  const admin = newPlayer("manager");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  try {
    await page.goto("/admin/tableau-de-bord");
    await openAdminSection(page, "Manager");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Règles");

    // One block open at a time (#1313): open each before filling it.
    const openBlock = (name: string) => page.locator("summary").filter({ hasText: name }).click();
    await openBlock("Budget et équipe");
    await page.getByLabel("Budget de départ (crédits)").fill("150");
    // The table of changes follows the typing, before anything is saved (#1313).
    await expect(
      page
        .getByRole("region", { name: "Ce qui change" })
        .getByRole("row", { name: /Budget de départ/ }),
    ).toContainText("150");
    await expect(page.getByLabel("Taille minimum d'une équipe")).toHaveValue(
      sql("select rules ->> 'minTeamSize' from manager_rules"),
    );
    await page.getByLabel("Sprint et haies, Par sexe, max").fill("3");
    await openBlock("Alignement");
    // Three families of two places by default (#2099); the preview follows the choice.
    const families = page.getByRole("group", { name: "Familles d'épreuves" });
    const places = page.getByRole("group", { name: "Places par famille" });
    await expect(
      families.getByRole("radio", { name: "3, avec les concours réunis" }),
    ).toBeChecked();
    await expect(places.getByRole("radio", { name: "2", exact: true })).toBeChecked();
    const preview = page.getByRole("list", { name: "Aperçu du stade" });
    await expect(preview.getByRole("list", { name: "Concours" })).toBeVisible();
    await families.getByText("4, sauts et lancers séparés").click();
    await places.getByText("3", { exact: true }).click();
    await expect(preview.getByRole("list", { name: "Lancers" }).getByRole("listitem")).toHaveCount(
      3,
    );
    await expect(page.getByText("12 titulaires et 4 remplaçants")).toBeVisible();
    await openBlock("Budget et équipe");
    await expect(page.getByLabel("Lancers, Par sexe, max")).toBeVisible();
    await openBlock("Alignement");
    await families.getByText("3, avec les concours réunis").click();
    await places.getByText("2", { exact: true }).click();
    await expect(page.getByText("6 titulaires et 4 remplaçants")).toBeVisible();
    // Two bounded round durations (#2509); the number of first rounds is no longer a setting.
    await openBlock("Mercato");
    await expect(page.getByText("Nombre de premiers tours")).toHaveCount(0);
    const firstRound = page.getByRole("group", { name: "1er tour" });
    const nextRounds = page.getByRole("group", { name: "Tours suivants" });
    await expect(firstRound.getByRole("radio")).toHaveCount(5);
    await firstRound.getByText("72 h", { exact: true }).click();
    await nextRounds.getByText("6 h", { exact: true }).click();
    await openBlock("Points");
    await expect(page.getByLabel("Diviseur des points des tables")).toHaveValue("10");
    await openBlock("Compétitions éligibles");
    await page.getByRole("checkbox", { name: new RegExp(meeting) }).check();
    await page.getByRole("button", { name: "Enregistrer ce bloc" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Règles enregistrées" })).toBeVisible();
    expect(sql("select rules ->> 'budget' from manager_rules")).toBe("150");
    expect(
      sql(`select q ->> 'maxPerSex' from manager_rules, jsonb_array_elements(rules -> 'quotas') q
           where q ->> 'family' = 'sprint'`),
    ).toBe("3");
    expect(
      sql(`select concat_ws('/', rules #>> '{rounds,firstHours}', rules #>> '{rounds,longRounds}',
                            rules #>> '{rounds,nextHours}') from manager_rules`),
    ).toBe("72/1/6");
    expect(sql("select rules -> 'lineup' ->> 'max' from manager_rules")).toBe("6");
    expect(sql("select rules -> 'lineup' ->> 'families' from manager_rules")).toBe("3");
    expect(
      sql(`select count(*) from manager_competitions mc join competitions c on c.id = mc.competition_id
           where c.slug = 'manager-${tag}'`),
    ).toBe("1");

    // The change is in the log of the back-office.
    await openAdminSection(page, "Historique");
    await expect(page.getByText("Règles Manager modifiées").first()).toBeVisible();

    // Rules whose starters and bench do not fit in the minimum team are refused.
    await openAdminSection(page, "Manager");
    await openBlock("Alignement");
    await page.getByLabel("Remplaçants sur le banc").fill("13");
    await page.getByRole("button", { name: "Enregistrer ce bloc" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "ne permettent pas de jouer" }),
    ).toBeVisible();
    expect(sql("select rules ->> 'budget' from manager_rules")).toBe("150");
  } finally {
    sql(`update manager_rules set rules = '${rules.replaceAll("'", "''")}'`);
    sql(`delete from competitions where slug = 'manager-${tag}'`);
  }
});
