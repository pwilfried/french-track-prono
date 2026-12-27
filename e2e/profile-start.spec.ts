import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { competitionEndingTheSeason } from "./competitions";
import { newPlayer, signUp, skipAnimalUnlock } from "./players";

test("a new player sees one card on the profile, then the full profile after a first computed event", async ({
  page,
}) => {
  // A competition of its own with one event, scored later for this player only.
  const tag = `e2e-start-${Date.now() % 1000000}`;
  // On the last day of today's season: still to come, yet counted in the season shown (#1225).
  competitionEndingTheSeason(tag, `Test profil ${tag}`);
  const player = newPlayer("start");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  skipAnimalUnlock(player.email);

  // No computed event: the hare on the track, the rule, then one card with a way to play (#2582).
  await expect(page.getByRole("img", { name: /^Lièvre en maillot, dossard/ })).toBeVisible();
  await expect(page.getByText(/Tu pars avec le lièvre/)).toBeVisible();
  const start = page.getByRole("region", {
    name: "Ton premier prono",
  });
  await expect(
    start.getByRole("link", { name: /Faire mon podium|Voir les compétitions/ }),
  ).toBeVisible();
  for (const name of [
    "Ta façon de jouer",
    "Tes chiffres",
    "Ta saison",
    "Ton meilleur coup",
    "Tes familles",
  ])
    await expect(page.getByRole("region", { name, exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Vitrine", exact: true })).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/pas encore classé/i);
  // No tabs for a new player: the card, then the start card.
  await expect(page.getByRole("tablist")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Changer de tenue" })).toHaveAttribute(
    "href",
    "/profil/tenue",
  );
  await expect(page.locator("main")).not.toContainText(/\b0\spt/);

  // « C'est quoi ? » explains the animal and the badges in a sheet, over the profile (#940).
  await page.getByRole("button", { name: "C'est quoi, l'animal et les badges ?" }).click();
  const help = page.getByRole("dialog", { name: "L'animal et les badges" });
  await expect(help.getByRole("heading", { name: "Les badges", exact: true })).toBeVisible();
  await help.getByRole("button", { name: "Fermer" }).click();
  await expect(help).toBeHidden();

  // A first computed event: the card gives way to the figures and the full grid of badges.
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
    select u.id, e.competition_id, e.id, 'prediction', 5, 'prediction',
           jsonb_build_object('reasons', '[]'::jsonb)
    from auth.users u, events e
    where u.email = '${player.email}' and e.slug = '${tag}-100m'`);
  // The profile degrades to its header when a read fails (readOr), which happens now and then on
  // the shared pre-production: read the page again until the figures are there.
  await expect(async () => {
    await page.goto("/profil");
    await expect(start).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Tes chiffres" })).toBeVisible({ timeout: 5000 });
  }).toPass({ timeout: 60000 });
  await page.getByRole("tab", { name: "Badges" }).click();
  await page.waitForURL(/\/profil\?vue=badges$/);
  await expect(
    page.getByRole("region", { name: "Ta façon de jouer" }).getByRole("listitem"),
  ).not.toHaveCount(0);

  sql(`delete from competitions where slug = '${tag}'`);
});
