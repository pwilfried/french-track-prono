import { expect } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { skipFirstMercatoGuide } from "./first-mercato";
import { chooseSeason, createLeague, ONE_ATHLETE_TEAM, test, spareAthlete } from "./manager-season";
import { newPlayer, signUp } from "./players";

test("each player closes their own mercato: the last one to close it starts the season (#1166)", async ({
  browser,
  season,
}) => {
  test.slow();
  const tag = `${Date.now() % 1000000}`;
  const league = `Chacun son mercato ${tag}`;
  const names = [`Clôture Une ${tag}`, `Clôture Deux ${tag}`, `Clôture Trois ${tag}`];
  const slugs = names.map((_, i) => `e2e-cloture-${i + 1}-${tag}`);
  names.forEach((name, i) => {
    sql(`insert into athletes (slug, name, country_code, gender, manager_price)
         values ('${slugs[i]}', '${name}', 'FRA', 'F', 10)`);
    sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
         select id, '100 m', true from athletes where slug = '${slugs[i]}'`);
  });
  // The rival can still recruit after round 2: their mercato does not close by itself.
  const spare = spareAthlete(tag);
  const owner = newPlayer("own-owner");
  const rival = newPlayer("own-rival");
  const ownerPage = await (await browser.newContext()).newPage();
  const rivalPage = await (await browser.newContext()).newPage();
  await skipFirstMercatoGuide(ownerPage);
  await skipFirstMercatoGuide(rivalPage);

  /**
   * Bids 10 on an athlete of the test from the catalogue. A bid replaces the previous one, so the
   * whole gesture is retried when a slow page swallowed it (pre-production, #1394).
   */
  const bid = async (page: typeof ownerPage, name: string) => {
    const card = page.getByRole("article", { name });
    await expect(async () => {
      if (!(await card.textContent())?.includes("Mon offre : 10 cr.")) {
        await page.reload();
        await card.getByRole("button", { name: "Enchérir" }).click({ timeout: 5_000 });
        await card.getByLabel(`Mon offre sur ${name}, en crédits`).fill("10", { timeout: 5_000 });
        await card.getByRole("button", { name: "Valider" }).click({ timeout: 5_000 });
        await card.getByRole("button", { name: "Fermer" }).click({ timeout: 5_000 });
      }
      await expect(card).toContainText("Mon offre : 10 cr.", { timeout: 10_000 });
    }).toPass({ timeout: 60_000 });
  };
  /** « J'ai fini ce tour », after its confirmation. */
  const finishRound = async (page: typeof ownerPage) => {
    const budget = page.getByRole("region", { name: "Mon budget" });
    await budget.getByRole("button", { name: "J'ai fini ce tour" }).click();
    await budget.getByRole("button", { name: "Oui, j'ai fini" }).click();
  };
  /** « J'ai fini mon mercato », after its confirmation. */
  const closeMine = async (page: typeof ownerPage) => {
    const budget = page.getByRole("region", { name: "Mon budget" });
    await budget.getByRole("button", { name: "J'ai fini mon mercato" }).click();
    await budget.getByRole("button", { name: "Oui, j'ai fini mon mercato" }).click();
  };

  try {
    await ownerPage.goto("/manager/creer");
    await signUp(ownerPage, owner);
    await ownerPage.waitForURL(/\/manager\/creer$/);
    await ownerPage.getByLabel("Nom de la ligue").fill(league);
    await chooseSeason(ownerPage, season);
    await createLeague(ownerPage);
    await expect(ownerPage.getByRole("heading", { level: 1 })).toHaveText(league);
    const code = sql(`select invite_code from manager_leagues where name = '${league}'`);
    await rivalPage.goto("/connexion?next=/manager");
    await signUp(rivalPage, rival);
    await rivalPage.waitForURL(/\/manager$/);
    await rivalPage.goto(`/manager/rejoindre?code=${code}`);
    await rivalPage.getByRole("button", { name: "Rejoindre la ligue" }).click();
    await expect(rivalPage.getByRole("heading", { level: 1 })).toHaveText(league);

    // Round 1 opened a minute ago; a team of one athlete is compliant.
    sql(`update manager_leagues
         set rules = rules || '{"budget": 100}' || '${ONE_ATHLETE_TEAM}',
         mercato_opened_at = now() - interval '1 minute' where name = '${league}'`);
    const id = sql(`select id from manager_leagues where name = '${league}'`);
    const catalogue = `/manager/${id}/catalogue?q=${tag}`;

    // The league shows the round under way and when the mercato ends at the latest.
    await ownerPage.goto(`/manager/${id}`);
    const calendar = ownerPage.getByRole("list", { name: "Calendrier des tours" });
    await expect(calendar.getByRole("listitem")).toHaveCount(1);
    await expect(calendar.getByRole("listitem").first()).toContainText("en cours");
    await expect(ownerPage.getByText(/^Le mercato se termine au plus tard le/)).toBeVisible();

    // Without an athlete, the owner cannot close their mercato yet, and sees why.
    await ownerPage.goto(catalogue);
    const budget = ownerPage.getByRole("region", { name: "Mon budget" });
    await expect(budget.getByRole("button", { name: "J'ai fini mon mercato" })).toBeDisabled();
    await expect(budget).toContainText("Pas encore : ton équipe n'est pas conforme.");

    // Round 1: one athlete each, both finish the round.
    await bid(ownerPage, names[0]!);
    await finishRound(ownerPage);
    await rivalPage.goto(catalogue);
    await bid(rivalPage, names[1]!);
    await finishRound(rivalPage);
    await rivalPage.waitForURL(/\/tour\/1$/);

    // The owner, whose team is now compliant, closes their own mercato.
    await ownerPage.goto(catalogue);
    await ownerPage.waitForURL(/\/tour\/1$/);
    await ownerPage.goto(catalogue);
    await closeMine(ownerPage);
    await expect(budget.getByText(/^Ton mercato est terminé/)).toBeVisible();
    await expect(budget.getByRole("list", { name: "Déjà signés" })).toContainText(names[0]!);
    await expect(ownerPage.getByRole("button", { name: "Enchérir" })).toHaveCount(0);

    // The rival goes on for one more round, alone: finishing it closes it at once.
    await rivalPage.goto(catalogue);
    const theirs = rivalPage.getByRole("region", { name: "Mon budget" });
    await bid(rivalPage, names[2]!);
    await finishRound(rivalPage);
    await rivalPage.waitForURL(/\/tour\/2$/);
    // The round closes on the server a moment after the redirect: reload until the signing shows.
    await expect(async () => {
      await rivalPage.goto(catalogue);
      await expect(theirs.getByRole("list", { name: "Déjà signés" })).toContainText(names[2]!, {
        timeout: 5_000,
      });
    }).toPass({ timeout: 30_000 });

    // Then the rival closes theirs, the last one: the mercato ends and the season starts.
    await closeMine(rivalPage);
    await expect(theirs.getByRole("status")).toContainText("Le mercato de cette ligue est clos");
    // The league page now shows matchday 1, no more mercato banner (#1169).
    await rivalPage.goto(`/manager/${id}`);
    await expect(rivalPage.getByRole("region", { name: /^Journée 1, / })).toContainText(
      "Alignement à faire",
    );
    await expect(rivalPage.getByText("Mercato terminé.")).toHaveCount(0);
    await ownerPage.goto(catalogue);
    await ownerPage.waitForURL(/\/tour\/2$/);
    await ownerPage.goto(`/manager/${id}`);
    await expect(ownerPage.getByRole("region", { name: /^Journée 1, / })).toBeVisible();
    await expect(ownerPage.getByText("Mercato terminé.")).toHaveCount(0);
  } finally {
    sql(`delete from manager_leagues where name = '${league}'`);
    sql(`delete from athletes where slug in ('${[...slugs, spare].join("', '")}')`);
  }
});
