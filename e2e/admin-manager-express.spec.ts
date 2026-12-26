import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

const EVENTS = [
  { key: "100m", discipline: "100 m", gender: "F" },
  { key: "1500m", discipline: "1500 m", gender: "M" },
  { key: "longueur", discipline: "Saut en longueur", gender: "F" },
] as const;
const PRICES = [15, 12, 10, 7, 4];

test("the admin prepares a Manager express evening and publishes it", async ({ page }) => {
  // A failed run leaves its competition and athletes behind (pre-production is never reset).
  sql(`delete from competitions where slug like 'express-e2e-%';
       delete from athletes where slug like 'express-e2e-%'`);
  const tag = `${Date.now() % 1000000}`;
  const slug = `express-e2e-${tag}`;
  const competitionId = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('${slug}', 'Soirée Express ${tag}', current_date + 10, current_date + 10) returning id`);
  const events = EVENTS.map((e, i) => {
    const eventId =
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      values ('${competitionId}', '${slug}-${e.key}', '${e.discipline}', '${e.gender}',
              now() + interval '10 days' + interval '15 minutes' * ${i},
              now() + interval '10 days' + interval '15 minutes' * ${i})
      returning id`);
    const names = PRICES.map((_, n) => `Express ${tag} ${e.key} ${n + 1}`);
    sql(`with a as (
        insert into athletes (slug, name, country_code, gender)
        select 'express-e2e-${tag}-${e.key}-' || n, 'Express ${tag} ${e.key} ' || n, 'FRA', '${e.gender}'
        from generate_series(1, ${PRICES.length}) n
        returning id, slug
      )
      insert into entries (event_id, athlete_id, season_best)
      select '${eventId}', id,
             case when '${e.key}' = 'longueur' then
               (array['6.80', '6.60', '6.40', '6.20'])[right(slug, 1)::int] end
      from a`);
    return { eventId, names };
  });
  const admin = newPlayer("express");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  try {
    // Express is no tab of Manager any more (#1314): it opens from its competition, same address.
    await page.goto("/admin/manager/express");
    const creation = page.getByRole("form", { name: "Nouvelle soirée" });
    await creation.getByLabel("Compétition").selectOption(slug);
    await creation.getByRole("button", { name: "Préparer la soirée" }).click();
    await page.waitForURL(/\/admin\/manager\/express\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "Préparer une soirée" })).toBeVisible();
    // The settings come from the evening, not from the screen.
    await expect(page.getByLabel("Crédits par joueur")).toHaveValue(
      sql(`select budget from express_evenings v join competitions c on c.id = v.competition_id
           where c.slug = '${slug}'`),
    );

    const fill = async (index: number) => {
      await page
        .getByRole("combobox", { name: `Épreuve ${index + 1}`, exact: true })
        .selectOption(events[index]!.eventId);
      for (const [n, name] of events[index]!.names.entries()) {
        await page.getByLabel(`Retenir ${name}`).check();
        await page.getByLabel(`Prix de ${name} (crédits)`).fill(String(PRICES[n]));
      }
    };
    await page.getByLabel("Crédits par joueur").fill("30");
    await fill(0);
    await fill(1);
    await expect(page.getByText("Il manque des épreuves")).toBeVisible();
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Enregistré." })).toBeVisible();

    await fill(2);
    // The suggested prices (#2513): the season bests of the third event, its favourite first.
    const jumpers = events[2]!.names;
    for (const name of jumpers.slice(1))
      await page.getByLabel(`Prix de ${name} (crédits)`).fill("");
    await page.getByLabel(`Prix de ${jumpers[0]} (crédits)`).fill("16");
    await page.getByRole("button", { name: "Proposer les prix" }).click();
    const note = page.getByRole("status").filter({ hasText: "sans marque" });
    await expect(note).toContainText("1 athlète sans marque");
    // Typed prices are kept and said so; the empty ones are filled.
    await expect(note).toContainText("1 prix déjà saisi, gardé");
    await expect(page.getByLabel(`Prix de ${jumpers[0]} (crédits)`)).toHaveValue("16");
    await page.getByRole("button", { name: "Le remplacer aussi" }).click();
    for (const [n, price] of [15, 12, 8, 5].entries())
      await expect(page.getByLabel(`Prix de ${jumpers[n]} (crédits)`)).toHaveValue(String(price));
    await expect(page.getByLabel(`Prix de ${jumpers[4]} (crédits)`)).toHaveValue("");
    await expect(page.getByText("Sans marque : prix à saisir", { exact: true })).toBeVisible();
    // Without it, no team is counted and the evening is not said ready (#2633).
    await expect(page.getByText("1 prix manque")).toBeVisible();
    await expect(page.getByText(/tiennent dans/)).toHaveCount(0);
    await expect(page.getByText("Le choix est ouvert, tu peux publier.")).toHaveCount(0);
    await page.getByLabel(`Prix de ${jumpers[4]} (crédits)`).fill("4");
    await expect(page.getByText(/tiennent dans 30 crédits/)).toBeVisible();
    await expect(page.getByText("Le choix est ouvert, tu peux publier.")).toBeVisible();
    await page.getByRole("button", { name: "Publier la soirée" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Soirée publiée" })).toBeVisible();
    await expect(page.getByLabel("Crédits par joueur")).toBeDisabled();
    // The screen still shows what was published, frozen.
    await expect(page.getByRole("combobox", { name: "Épreuve 1", exact: true })).toHaveValue(
      events[0]!.eventId,
    );
    await expect(page.getByLabel(`Retenir ${events[2]!.names[0]}`)).toBeChecked();
    expect(
      sql(`select count(*) from express_evenings v join competitions c on c.id = v.competition_id
           where c.slug = '${slug}' and v.published_at is not null`),
    ).toBe("1");
  } finally {
    deleteCompetition(slug);
    sql(`delete from athletes where slug like 'express-e2e-${tag}-%'`, { idempotent: true });
  }
});
