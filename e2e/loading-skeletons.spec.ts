import type { Locator } from "@playwright/test";

import { expect, mainOf, type Page, test } from "./fixtures";

import { competitionEndingTheSeason, deleteCompetition } from "./competitions";
import { joinLeagueFor, newPlayer, signUp } from "./players";

/**
 * What a request of the router is, from its headers. Next prefetches a route in two phases, for
 * every link on screen: first the route trees (`next-router-segment-prefetch: /_tree`) of all the
 * links, then their segments. Without Partial Prerendering, the segments up to the loading
 * boundary come in one more request (`next-router-prefetch: 1`, no segment header): only then is
 * the skeleton in the router's cache (#1971).
 */
function kindOf(headers: Record<string, string>) {
  const segment = headers["next-router-segment-prefetch"];
  if (segment === "/_tree") return "prefetch:tree";
  if (segment) return `prefetch:segment ${segment}`;
  if ("next-router-prefetch" in headers) return "prefetch:loading-boundary";
  if ("rsc" in headers) return "navigation";
  return "document";
}

type Seen = {
  order: number;
  at: number;
  path: string;
  url: string;
  kind: string;
  headers: string;
  outcome: string;
};

/**
 * Notes every request of the app's pages (route tree, segments, navigation), in order. The test
 * waits on it for the prefetch of a link, and prints it when a step fails: the CI log is read from
 * the phone, where the `trace.zip` cannot be opened (#1971).
 */
function watchRouter(page: Page) {
  const seen: Seen[] = [];
  const start = Date.now();
  const byRequest = new Map<object, Seen>();
  const notes: string[] = [];
  const note = (text: string) => notes.push(`+${Date.now() - start} ms ${text}`);

  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/_next/") || request.resourceType() === "image") return;
    const headers = request.headers();
    if (!("rsc" in headers) && request.resourceType() !== "document") return;
    const entry: Seen = {
      order: seen.length + 1,
      at: Date.now() - start,
      path: url.pathname,
      url: url.pathname + url.search,
      kind: kindOf(headers),
      headers: Object.entries(headers)
        .filter(([name]) => name.startsWith("next-router-") || name === "next-url")
        .map(([name, value]) => `${name}=${value.length > 80 ? `${value.slice(0, 80)}…` : value}`)
        .join(" "),
      outcome: "pending",
    };
    seen.push(entry);
    byRequest.set(request, entry);
  });
  page.on("requestfinished", async (request) => {
    const entry = byRequest.get(request);
    if (!entry) return;
    const response = await request.response().catch(() => null);
    entry.outcome = `${response?.status() ?? "?"} at +${Date.now() - start} ms`;
  });
  page.on("requestfailed", (request) => {
    const entry = byRequest.get(request);
    if (entry)
      entry.outcome = `failed (${request.failure()?.errorText}) at +${Date.now() - start} ms`;
  });

  const prefetchesOf = (path: string) =>
    seen.filter((entry) => entry.path === path && entry.kind.startsWith("prefetch:"));

  return {
    note,
    /**
     * Waits until the skeleton of a path is in the router's cache: a prefetch of its segments (not
     * only its route tree) has come back, and none of its prefetches is still on its way. A tap
     * before that waits for the server's answer, which the test holds back: no skeleton, whatever
     * the app does (#1971).
     */
    async prefetched(path: string) {
      await expect
        .poll(() => {
          const prefetches = prefetchesOf(path);
          const segments = prefetches.filter((entry) => entry.kind !== "prefetch:tree");
          return (
            segments.some((entry) => /^2\d\d /.test(entry.outcome)) &&
            prefetches.every((entry) => entry.outcome !== "pending")
          );
        })
        .toBe(true);
      note(`prefetched ${path}`);
    },
    report(path: string) {
      const lines = seen
        .filter((entry) => entry.path === path)
        .map(
          (entry) =>
            `  #${entry.order} +${entry.at} ms ${entry.kind} ${entry.url} → ${entry.outcome}\n      ${entry.headers}`,
        );
      return [`Requests of ${path}:`, ...lines, "Steps:", ...notes.map((n) => `  ${n}`)].join("\n");
    },
  };
}

/**
 * Holds back the server's answer to the navigation to a path (not its prefetch) until `release()`
 * is called, so the test sees the page the player sees during the wait, without guessing a
 * duration (#1856).
 */
async function holdAnswerOf(page: Page, pathname: string, note: (text: string) => void) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(
    (url) => url.pathname === pathname,
    async (route) => {
      if ("next-router-prefetch" in route.request().headers()) return route.continue();
      note(`navigation to ${pathname} held`);
      await gate;
      await route.continue();
    },
  );
  return release;
}

/**
 * Taps a link and expects the skeleton at once, in place of the page the link was on. On failure,
 * prints what the router fetched for the path and what the page showed (#1971).
 */
async function tapShowsSkeleton(
  page: Page,
  router: ReturnType<typeof watchRouter>,
  link: Locator,
  path: string,
  status: string,
) {
  const release = await holdAnswerOf(page, path, router.note);
  router.note(`tap on ${path}`);
  await link.click();
  try {
    await expect(page.locator("main[aria-busy]").getByRole("status")).toHaveText(status);
    await expect(link).toBeHidden();
  } catch (error) {
    console.log(
      [
        `#1971: no skeleton after the tap on ${path}`,
        `URL: ${page.url()}`,
        `main[aria-busy]: ${await page.locator("main[aria-busy]").count()}, link shown: ${await link.isVisible()}`,
        `main: ${(await mainOf(page).allInnerTexts()).join(" | ").replace(/\s+/g, " ").slice(0, 200) || "(none)"}`,
        router.report(path),
      ].join("\n"),
    );
    throw error;
  } finally {
    release();
  }
}

test("a tap on a league or a competition shows its skeleton at once, never the previous page", async ({
  page,
}) => {
  const router = watchRouter(page);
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
  await router.prefetched(leaguePath);
  await tapShowsSkeleton(page, router, leagueLink, leaguePath, "Chargement de la ligue…");
  await expect(page).toHaveURL(new RegExp(`${leaguePath}$`));
  // The competition has a final to predict, so the league opens on « Pronos »: the list of its
  // competitions is on the « Classement » tab.
  await page.goto(`${leaguePath}?onglet=classement`);
  const competitionLink = page.getByRole("link", { name: `Test ${competition}` });
  await expect(competitionLink).toBeVisible();

  // The competition: the league is replaced by the skeleton, then by the competition.
  const competitionPath = `/competitions/${competition}`;
  await router.prefetched(competitionPath);
  await tapShowsSkeleton(
    page,
    router,
    competitionLink,
    competitionPath,
    "Chargement de la compétition…",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Test ${competition}`);

  deleteCompetition(competition);
});

test("the helper of the specs finds the page that arrived, never the skeleton beside it", async ({
  page,
}) => {
  await page.setContent(`<main id="main" aria-busy="true">Chargement</main>`);
  await expect(mainOf(page)).toHaveCount(0);

  await page.setContent(
    `<main id="main" aria-busy="true">Chargement</main><main id="main">La page</main>`,
  );
  await expect(mainOf(page)).toHaveText("La page");
});
