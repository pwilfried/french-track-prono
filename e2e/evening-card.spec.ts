import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

test("a player shares the story card of their evening once its results are in (#1353)", async ({
  page,
}) => {
  // Without a session there is no card: no address reveals another player's evening.
  expect((await page.request.get("/profil/soiree")).status()).toBe(401);

  // A competition of its own under way, with a final run a minute ago: tonight's evening.
  const tag = `e2e-evening-${Date.now() % 1000000}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test soirée ${tag}', current_date - 1, current_date + 1)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${tag}-100m', '100 m', 'F', now() - interval '1 minute',
           now() - interval '2 minutes'
    from c`);
  const player = newPlayer("evening");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);

  // Before any prediction of the evening, nothing is offered.
  expect((await page.request.get("/profil/soiree")).status()).toBe(404);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Partager ma soirée" })).toHaveCount(0);

  // The result is in: 12 points on the final.
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
    select u.id, e.competition_id, e.id, 'prediction', 12, 'prediction',
           jsonb_build_object('reasons', '[{"kind":"perfect_podium"}]'::jsonb)
    from auth.users u, events e
    where u.email = '${player.email}' and e.slug = '${tag}-100m'`);

  // The card is a story-sized PNG of the signed-in player.
  const card = await page.request.get("/profil/soiree");
  expect(card.status()).toBe(200);
  expect(card.headers()["content-type"]).toBe("image/png");
  // No shared cache keeps the card of a player (#2362).
  expect(card.headers()["cache-control"]).toBe("private, no-store");
  const png = await card.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);

  // The home offers it; a device that cannot share files downloads it.
  await page.reload();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true });
  });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Partager ma soirée" }).click();
  expect((await download).suggestedFilename()).toBe("ma-soiree-french-track-prono.png");

  deleteCompetition(tag);
});

test("the home shows « Hier soir » the morning after an evening played (#2318)", async ({
  page,
}) => {
  // A competition under way, with a final run at 02:00 in Paris, the last night of the previous competition day (the day starts at 06:00).
  const tag = `e2e-recap-${Date.now() % 1000000}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test récap ${tag}', current_date - 2, current_date + 1)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${tag}-100m', '100 m', 'F',
           (date_trunc('day', now() at time zone 'Europe/Paris' - interval '6 hours')
             + interval '2 hours') at time zone 'Europe/Paris',
           (date_trunc('day', now() at time zone 'Europe/Paris' - interval '6 hours')
             + interval '1 hour') at time zone 'Europe/Paris'
    from c`);
  const player = newPlayer("recap");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
    select u.id, e.competition_id, e.id, 'prediction', 12, 'prediction',
           jsonb_build_object('reasons', '[{"kind":"perfect_podium"}]'::jsonb)
    from auth.users u, events e
    where u.email = '${player.email}' and e.slug = '${tag}-100m'`);

  await page.goto("/");
  const recap = page.getByRole("region", { name: "Tu as gagné" });
  await expect(recap).toBeVisible();
  await expect(recap.getByTestId("morning-recap-points")).toHaveText("+12 pts");
  await expect(recap.getByText("Ton meilleur coup")).toBeVisible();
  // Without a league, the place is the one in « Général »: no mini race and nobody in front.
  await expect(recap.getByText(/\d+(er|e) au Général/)).toBeVisible();
  await expect(recap.getByTestId("morning-recap-race")).toHaveCount(0);
  await expect(recap.getByRole("button", { name: "Partager ma soirée" })).toBeVisible();
  await recap.getByRole("link", { name: "Voir le détail" }).click();
  await expect(page).toHaveURL(/\/mes-points/);

  deleteCompetition(tag);
});
