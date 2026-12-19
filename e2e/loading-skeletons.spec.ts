import { expect, test, type Page } from "./fixtures";

import { comingCompetition, deleteCompetition } from "./competitions";
import { joinLeagueFor, newPlayer, signUp } from "./players";

/**
 * Holds back the server's answer for a path until `release()` is called, so the test sees the page
 * the player sees during the wait, without guessing a duration (#1856).
 */
async function holdAnswerOf(page: Page, pathname: string) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      await gate;
      await route.continue();
    },
  );
  return release;
}

test("a tap on a league or a competition shows its skeleton at once, never the previous page", async ({
  page,
}) => {
  const player = newPlayer("skeleton");
  const competition = comingCompetition(`e2e-skeleton-${Date.now() % 1000000}`);

  await page.goto("/connexion?next=/ligues");
  await signUp(page, player);
  await page.waitForURL(/\/ligues$/);
  joinLeagueFor(player.email, competition);
  await page.reload();

  // The league: the list is replaced by the skeleton, then by the league.
  const leagueLink = page.getByRole("link", { name: /Ligue E2E/ });
  const leaguePath = (await leagueLink.getAttribute("href"))!;
  const releaseLeague = await holdAnswerOf(page, leaguePath);
  await leagueLink.click();
  await expect(page.locator("main[aria-busy]").getByRole("status")).toHaveText(
    "Chargement de la ligue…",
  );
  await expect(leagueLink).toBeHidden();
  releaseLeague();
  await expect(page).toHaveURL(new RegExp(`${leaguePath}$`));
  const competitionLink = page.getByRole("link", { name: `Test ${competition}` });
  await expect(competitionLink).toBeVisible();

  // The competition: the league is replaced by the skeleton, then by the competition.
  const competitionPath = `/competitions/${competition}`;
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
