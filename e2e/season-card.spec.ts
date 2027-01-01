import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { competitionEndingTheSeason, enterResult } from "./competitions";
import { newPlayer, signUp, skipAnimalUnlock } from "./players";

test("a player shares the season card: native share on mobile, a download otherwise", async ({
  page,
}) => {
  // Without a session there is no card.
  expect((await page.request.get("/profil/carte")).status()).toBe(401);

  // A competition of its own with one event, and 12 points on it.
  const tag = `e2e-card-${Date.now() % 1000000}`;
  // On the last day of today's season: still to come, yet counted in the season shown (#1225).
  competitionEndingTheSeason(tag, `Test carte ${tag}`);
  // A result, as the season shown is the latest with one: pre-production holds older ones.
  enterResult(`${tag}-100m`);
  const player = newPlayer("card");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  skipAnimalUnlock(player.email);
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
    select u.id, e.competition_id, e.id, 'prediction', 12, 'prediction',
           jsonb_build_object('reasons', '[{"kind":"perfect_podium"}]'::jsonb)
    from auth.users u, events e
    where u.email = '${player.email}' and e.slug = '${tag}-100m'`);

  // The card is a story-sized PNG of the signed-in player.
  const card = await page.request.get("/profil/carte");
  expect(card.status()).toBe(200);
  expect(card.headers()["content-type"]).toBe("image/png");
  // No shared cache keeps it, and an address naming another player still gives one's own (#2362).
  expect(card.headers()["cache-control"]).toBe("private, no-store");
  const png = await card.body();
  const named = await page.request.get("/profil/carte?user=someone-else&pseudo=someone-else");
  expect(png.equals(await named.body())).toBe(true);
  expect(png.byteLength).toBeGreaterThan(10_000);
  // Story-sized: 1080 × 1920, read from the PNG header.
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);

  // A device that cannot share files downloads the image.
  await page.reload();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true });
  });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Partager ma carte de saison" }).click();
  expect((await download).suggestedFilename()).toBe("ma-saison-french-track-prono.png");

  // A phone opens its share sheet with the image. The card is rendered again on the server,
  // which can take longer than a poll's 5 s on CI: wait for the response and for the call.
  await page.evaluate(() => {
    const shared = new Promise<string[]>((resolve) => {
      Object.defineProperty(navigator, "share", {
        value: async (data: { files: File[] }) => {
          resolve(data.files.map((f) => `${f.name} ${f.type}`));
        },
        configurable: true,
      });
    });
    Object.assign(window, { shared });
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
  });
  const rendered = page.waitForResponse((r) => r.url().endsWith("/profil/carte"));
  await page.getByRole("button", { name: "Partager ma carte de saison" }).click();
  expect((await rendered).status()).toBe(200);
  expect(
    await page.evaluate(() => (window as unknown as { shared: Promise<string[]> }).shared),
  ).toEqual(["ma-saison-french-track-prono.png image/png"]);

  sql(`delete from competitions where slug = '${tag}'`);
});
