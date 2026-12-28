import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { defaultCompetitionSlug } from "./competitions";
import { addFriendTo, joinLeagueFor, newPlayer, signUp, skipLeagueSheet } from "./players";

test("a visitor sees one main action above the fold, how to play and the next competition", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Devine le podium. Bats tes amis.",
  );
  const play = page.getByRole("link", { name: "Faire mon premier prono" });
  await expect(play).toBeInViewport();
  const box = (await play.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  await expect(play).toHaveAttribute("href", /^\/connexion\?next=%2Fepreuves%2F.+$/);
  await expect(page.getByRole("navigation", { name: "Types de compétition" })).toHaveCount(0);

  const steps = page.getByRole("region", { name: "Et pour de vrai ?" });
  await expect(steps.locator("ol > li")).toHaveCount(3);
  await expect(page.getByRole("figure", { name: "Les copains du stade" })).toContainText("Exemple");
  await expect(page.getByRole("link", { name: "Créer une ligue" })).toBeVisible();
  // No podcast block for a visitor: the footer keeps FrenchTrack's accounts (#711).
  await expect(
    page.getByRole("contentinfo").getByRole("link", { name: "Instagram (nouvel onglet)" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Voir les épreuves" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/competitions\\?competition=${defaultCompetitionSlug()}$`),
  );
});

test("a visitor plays the trial race on the phone, scored by the scale, and plays again", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Without motion the result shows at once (#2101).
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const race = page.getByRole("list", { name: "Course d'essai : 100 m femmes" });
  const status = page.getByRole("status").filter({ hasText: /Qui finit|À vos marques|pts?/ });
  await expect(status).toHaveText("Qui finit 1re ?");

  // The race stays on the phone: nothing goes to the server from the first tap on (the
  // prefetch of a link by Next.js, and the images and fonts the browser loads when a text
  // first shows, are not the race).
  const requests: string[] = [];
  page.on("request", (request) => {
    const headers = request.headers();
    if (!headers["next-router-prefetch"] && !["image", "font"].includes(request.resourceType()))
      requests.push(`${request.method()} ${request.url()}`);
  });
  await race.getByRole("button", { name: /^Nora,/ }).click();
  await expect(race.getByRole("button", { name: /^Nora,/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await race.getByRole("button", { name: /^Nora,/ }).click();
  await expect(race.getByRole("button", { name: /^Nora,/ })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  for (const name of ["Zoé", "Kim", "Awa"])
    await race.getByRole("button", { name: new RegExp(`^${name},`) }).click();
  await expect(status).toHaveText("À vos marques");
  const start = page.getByRole("button", { name: "Donner le départ" });
  await expect(start).toBeInViewport();
  await start.click();
  await expect(status).toContainText(/\d+\spts?/);
  await expect(status).toContainText(/(Le podium parfait vaut \d+ points|Il n'y a pas mieux)\./);
  expect(requests).toEqual([]);

  const play = page.getByRole("link", { name: "Faire mon premier prono" });
  await expect(play).toHaveAttribute("href", /^\/connexion/);
  await page.getByRole("button", { name: "Refaire la course" }).click();
  await expect(status).toHaveText("Qui finit 1re ?");
});

test("a visitor sees a competition, its next events and reaches the full list", async ({
  page,
}) => {
  await page.goto("/competitions/ultimate-championship-2026");

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Its next events while open, its last ones once over (#2103).
  await expect(
    page.getByRole("heading", { name: /^(Prochaines|Dernières) épreuves$/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Navigation principale" }).first(),
  ).toBeAttached();

  await page.getByRole("link", { name: /^Voir les \d+ épreuves$/ }).click();
  await expect(page).toHaveURL(/\/competitions\?competition=ultimate-championship-2026$/);
});

test("the app can be installed: the manifest and its icons are served", async ({
  page,
  request,
}) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();

  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({
    display: "standalone",
    start_url: "/",
    scope: "/",
    short_name: "FrenchTrack",
  });
  for (const icon of manifest.icons as { src: string }[]) {
    const response = await request.get(icon.src);
    expect(response.headers()["content-type"]).toContain("image/png");
  }
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    /apple-touch-icon\.png/,
  );
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    "content",
    /link-preview\.png/,
  );
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
    "content",
    "FrenchTrack",
  );
  await expect(page.locator('link[rel="icon"][sizes="32x32"]')).toHaveAttribute(
    "href",
    /favicon-32\.png/,
  );
  expect((await request.get("/favicon.ico")).ok()).toBe(true);
});

/**
 * The open final of a competition closest to its lock (run `npm run db:open-events` first). With
 * `margin`, one that stays open long enough to predict it: on pre-production the finals lock on
 * the real clock, and one may lock during the test (#953).
 */
function closestFinal(competition: string, margin = "0 seconds") {
  const slug = sql(
    `select e.slug from events e join competitions c on c.id = e.competition_id
     where c.slug = '${competition}' and e.round = 'final'
       and e.lock_at > now() + interval '${margin}'
     order by e.lock_at, e.starts_at, e.slug limit 1`,
  );
  expect(slug, "no open final: run npm run db:open-events").not.toBe("");
  return slug;
}

test("a new player without a league is asked for a first podium, then for a league", async ({
  page,
}) => {
  const player = newPlayer("home");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Bienvenue, ${player.pseudo}`);
  // « À jouer » first (#1495): the evening card of « Mes pronos » and the button chaining its
  // finals. Without a league (#1842) the predictions are free: « finales ouvertes », no ring and
  // no « à faire ». Other specs create their own finals: only the shape is fixed.
  const evening = page.getByRole("region", { name: "La prochaine soirée" });
  await expect(evening).toContainText(/Première fermeture dans/);
  await expect(evening.getByRole("heading", { name: /^\d+ finales? ouvertes?$/ })).toBeVisible();
  await expect(evening).toContainText("Pronos libres");
  await expect(evening.getByRole("img", { name: /podiums? posés? sur \d+/ })).toHaveCount(0);
  await expect(evening).not.toContainText("à faire");
  const play = evening.getByRole("link", { name: "Choisir mes finales" });
  await expect(play).toHaveAttribute("href", /^\/epreuves\/[^/]+/);
  await expect(play).toBeInViewport();
  // Each final of the evening is an animal, 44 px, opening its final.
  const animal = evening.locator('a[href^="/epreuves/"][aria-label*="podium à faire"]').first();
  expect((await animal.boundingBox())!.width).toBeGreaterThanOrEqual(44);
  // The evening card is the first block (#932).
  const first = page.locator("main section[aria-label], main section[aria-labelledby]").first();
  await expect(first).toHaveAttribute("aria-label", "La prochaine soirée");

  // Before a first prediction, the three steps on one line (#476), closed with ×.
  const steps = page.getByRole("region", { name: "Comment ça marche" });
  await expect(steps.locator("ol > li")).toHaveCount(3);

  // Without a league, « Toi et tes potes » proposes one (#1451).
  const league = page.getByRole("region", { name: "C'est entre amis que ça se joue" });
  await expect(league.getByRole("link", { name: "Créer ma ligue" })).toHaveAttribute(
    "href",
    "/ligues/creer",
  );
  await expect(league.getByRole("link", { name: "Ou rejoindre une ligue publique" })).toBeVisible();
  // One community card, and « Tout voir » to its page.
  const community = page.getByRole("region", { name: "Ma communauté" });
  await expect(community.getByRole("link", { name: /^Tout voir/ })).toHaveAttribute(
    "href",
    "/communaute",
  );
  // No podcast card any more: the footer keeps FrenchTrack's accounts and the legal links.
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "Instagram (nouvel onglet)" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "Mentions légales" })).toBeVisible();
  await expect(footer.getByRole("link", { name: "Confidentialité" })).toBeVisible();

  // The old blocks are gone, and no block is left empty.
  const main = page.locator("main");
  await expect(main).not.toContainText("Aucune");
  await expect(main).not.toContainText("Choisis ta compétition");
  await expect(main).not.toContainText("Prochaines compétitions");
  for (const name of [
    "Dernier résultat",
    "Plus pour toi",
    "Battez FrenchTrack",
    "Le podcast FrenchTrack",
    "French Track Manager",
  ]) {
    await expect(page.getByRole("region", { name })).toHaveCount(0);
  }

  await steps.getByRole("button", { name: "Masquer « Comment ça marche »" }).click();
  await expect(steps).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Comment ça marche" })).toHaveCount(0);

  await play.click();
  await expect(page).toHaveURL(/\/epreuves\/[^/]+$/);
});

test("a player in a league sees their place among their friends and their next final after a prediction", async ({
  page,
}) => {
  const slug = closestFinal("ultimate-championship-2026", "3 minutes");
  const player = newPlayer("home-league");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  joinLeagueFor(player.email, "ultimate-championship-2026");

  await page.goto(`/epreuves/${slug}`);
  const athletes = page.locator("li > button[aria-pressed]");
  for (const index of [0, 1, 2]) await athletes.nth(index).click();
  await page.getByRole("button", { name: "Enregistrer mon podium" }).click();
  await skipLeagueSheet(page);
  await expect(page.getByRole("status")).toContainText("Podium enregistré");

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Salut ${player.pseudo}`);
  await expect(page.getByRole("region", { name: "Comment ça marche" })).toHaveCount(0);
  // The final just predicted, if it is in tonight's card, is ticked there; else not shown.
  const evening = page.getByRole("region", { name: "La prochaine soirée" });
  await expect(
    evening.locator(`a[href="/epreuves/${slug}"][aria-label*="podium à faire"]`),
  ).toHaveCount(0);

  // « Toi et tes potes » (#1451): the league, my place, my line highlighted, its ranking.
  const leagueId = sql(`select lm.league_id from league_members lm
    join auth.users u on u.id = lm.user_id where u.email = '${player.email}' limit 1`);
  const friend = addFriendTo(`/ligues/${leagueId}`, `home-${Date.now() % 1000000}`);
  try {
    await page.reload();
    const league = page.getByRole("region", { name: "Toi et tes potes" });
    await expect(league).toContainText("Ligue E2E");
    await expect(league).toContainText("sur 2");
    await expect(league.locator('li[aria-current="true"]')).toContainText("Toi");
    await expect(league.getByRole("link", { name: "Voir le classement" })).toHaveAttribute(
      "href",
      `/ligues/${leagueId}`,
    );
  } finally {
    sql(`delete from auth.users where email = '${friend}'`);
  }
  await expect(page.locator("main")).not.toContainText("Aucune");
});

test("the header's sign-in link brings a player back to the home page", async ({ page }) => {
  await page.goto("/regles");
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Se connecter", exact: true }),
  ).toHaveAttribute("href", "/connexion?next=%2F");
});
