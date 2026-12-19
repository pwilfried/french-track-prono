import { expect, test, type Page } from "./fixtures";

import { competitionEndingTheSeason, deleteCompetition } from "./competitions";
import { joinLeagueFor, newPlayer, signUp } from "./players";

const isPrefetch = (headers: Record<string, string>) => "next-router-prefetch" in headers;

/**
 * Waits until every prefetch request of a path has finished: a tap before that waits for the
 * server without a skeleton, which is not the case under test (#1856). A route is prefetched in
 * several requests (route tree, then its segments, the loading one included), so the first answer
 * is not enough: on a loaded runner the tap could beat the loading segment.
 */
function trackPrefetches(page: Page) {
  const pending = new Map<string, number>();
  const finished = new Map<string, number>();
  const pathOf = (url: string) => new URL(url).pathname;
  const settle = (request: { url(): string; headers(): Record<string, string> }) => {
    if (!isPrefetch(request.headers())) return;
    const path = pathOf(request.url());
    pending.set(path, (pending.get(path) ?? 1) - 1);
    finished.set(path, (finished.get(path) ?? 0) + 1);
  };
  page.on("request", (request) => {
    if (!isPrefetch(request.headers())) return;
    const path = pathOf(request.url());
    pending.set(path, (pending.get(path) ?? 0) + 1);
  });
  page.on("requestfinished", settle);
  page.on("requestfailed", settle);
  return async (pathname: string) => {
    const settled = () => (finished.get(pathname) ?? 0) > 0 && (pending.get(pathname) ?? 0) <= 0;
    // Twice in a row, a moment apart: a segment request can start right after the route tree.
    await expect.poll(settled).toBe(true);
    await expect.poll(settled, { intervals: [250, 250] }).toBe(true);
  };
}

/**
 * Holds back the server's answer to the navigation to a path (not its prefetch) until `release()`
 * is called, so the test sees the page the player sees during the wait, without guessing a
 * duration (#1856).
 */
async function holdAnswerOf(page: Page, pathname: string) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      if (isPrefetch(route.request().headers())) return route.continue();
      await gate;
      await route.continue();
    },
  );
  return release;
}

test("a tap on a league or a competition shows its skeleton at once, never the previous page", async ({
  page,
}) => {
  const prefetched = trackPrefetches(page);
  const player = newPlayer("skeleton");
  // In today's season: the league page lists only the competitions of the season it shows.
  const slug = `e2e-skeleton-${Date.now() % 1000000}`;
  const competition = competitionEndingTheSeason(slug, `Test ${slug}`);

  await page.goto("/connexion?next=/ligues");
  await signUp(page, player);
  await page.waitForURL(/\/ligues$/);
  joinLeagueFor(player.email, competition);
  await page.reload();

  // The league: the list is replaced by the skeleton, then by the league.
  const leagueLink = page.getByRole("link", { name: /Ligue E2E/ });
  const leaguePath = (await leagueLink.getAttribute("href"))!;
  await prefetched(leaguePath);
  const releaseLeague = await holdAnswerOf(page, leaguePath);
  await leagueLink.click();
  await expect(page.locator("main[aria-busy]").getByRole("status")).toHaveText(
    "Chargement de la ligue…",
  );
  await expect(leagueLink).toBeHidden();
  releaseLeague();
  await expect(page).toHaveURL(new RegExp(`${leaguePath}$`));
  // The competition has a final to predict, so the league opens on « Pronos »: the list of its
  // competitions is on the « Classement » tab.
  await page.goto(`${leaguePath}?onglet=classement`);
  const competitionLink = page.getByRole("link", { name: `Test ${competition}` });
  await expect(competitionLink).toBeVisible();

  // The competition: the league is replaced by the skeleton, then by the competition.
  const competitionPath = `/competitions/${competition}`;
  await prefetched(competitionPath);
  const releaseCompetition = await holdAnswerOf(page, competitionPath);
  await competitionLink.click();
  await expect(page.locator("main[aria-busy]").getByRole("status")).toHaveText(
    "Chargement de la compétition…",
  );
  await expect(competitionLink).toBeHidden();
  releaseCompetition();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Test ${competition}`);

  deleteCompetition(competition);
});
