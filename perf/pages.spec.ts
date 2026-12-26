import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
  Response,
} from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { test } from "../e2e/fixtures";
import { newPlayer, signUp } from "../e2e/players";
import {
  median,
  renderColdTable,
  renderTable,
  slowest,
  type ColdResult,
  type PageResult,
  type Timings,
} from "./report";
import { performanceAdvisors, requestsIn, slowestQueries, type Window } from "./supabase";

/**
 * Measures the main pages of pre-production (#1852): time to first byte, time until the main
 * content shows (largest contentful paint) and until the page answers (hydrated), on a normal
 * connection and on a slow phone, plus the Supabase requests of each visit. Writes
 * perf-results/<date>.md (to copy into docs/performance.md) and its JSON.
 *
 * Each visit opens a fresh browser context (empty cache: a first visit). The first visit of a
 * page is a warm-up, not counted (a sleeping server function would weigh on one page only).
 *
 * PERF_COLD=15 measures that first visit instead (#2528): before each page, nobody visits for
 * 15 minutes, so the server falls asleep and its cached data expires. Normal connection only, no request count.
 */
const VISITS = Number(process.env.PERF_VISITS ?? 3);
const COLD_MINUTES = Number(process.env.PERF_COLD || 0);
/** « Fast 4G » of Chrome DevTools, with the CPU slowed 4×: a mid-range phone. */
const SLOW_PHONE = {
  cpu: 4,
  latency: 150,
  download: (9 * 1024 * 1024) / 8,
  upload: (1.5 * 1024 * 1024) / 8,
};
const MANAGER_DEMO_LEAGUE = "/manager/00000000-0000-4000-9b00-000000000001";
const LEAGUE_NAME = "Démo Les Sprinteurs";

// PERF_ONLY="Accueil,Profil": measure only these pages. Vercel stops a machine that keeps
// visiting for about five minutes, so the run is cut into batches of four or five pages.
const only = (process.env.PERF_ONLY ?? "")
  .split(",")
  .map((name) => name.trim())
  .filter(Boolean);

const withPlayer = Boolean(
  process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_ACCESS_TOKEN,
);

test("measures the speed of the main pages", async ({ browser, page }) => {
  const player = newPlayer("perf");
  if (withPlayer) {
    await page.goto("/connexion");
    await signUp(page, player);
    sql(
      `insert into league_members (league_id, user_id)
      select l.id, u.id from leagues l, auth.users u
      where l.name = '${LEAGUE_NAME}' and u.email = '${player.email}'
      on conflict do nothing`,
      // The public cache is left as it is: the run measures pre-production as players find it.
      { keepCache: true },
    );
    if (process.env.PERF_ACTIVE) sql(activePlayerSql(player.email), { keepCache: true });
  } else {
    console.warn("No SUPABASE_SERVICE_ROLE_KEY: visitor pages only, no request count.");
  }
  // The session of the player (and Vercel's bypass cookie), for the fresh context of each visit.
  const state = await page.context().storageState();

  try {
    const pages = await mainPages(browser, state);
    if (COLD_MINUTES > 0) {
      await measureCold(browser, state, pages);
      return;
    }
    const results: (PageResult & { windows: Window[]; finalPath: string })[] = [];
    for (const { name, path } of pages) {
      const normal = await visits(browser, state, path, false);
      const slow = await visits(browser, state, path, true);
      results.push({
        name,
        path,
        finalPath: normal.finalPath,
        normal: normal.timings,
        slow: slow.timings,
        requests: null,
        windows: normal.windows,
      });
      console.log(
        `${name} ${path} → ${normal.finalPath}: ${JSON.stringify(normal.timings)} / ${JSON.stringify(slow.timings)}`,
      );
    }

    // The gateway log arrives with a delay.
    const paths: Record<string, { path: string; n: number }[]> = {};
    if (withPlayer) {
      await new Promise((resolve) => setTimeout(resolve, 90_000));
      for (const result of results) {
        const counts = [];
        for (const window of result.windows) {
          const logged = await requestsIn(window);
          if (logged) {
            counts.push(logged.count);
            paths[result.name] = logged.paths.slice(0, 8);
          }
        }
        result.requests = median(counts);
      }
    }
    writeReport(results, paths, await performanceAdvisors(), slowestQueries());
  } finally {
    if (withPlayer)
      sql(`delete from auth.users where email = '${player.email}'`, { keepCache: true });
  }
});

/** The first visit of each page after COLD_MINUTES without any, then the usual visits (#2528). */
async function measureCold(
  browser: Browser,
  state: StorageState,
  pages: { name: string; path: string }[],
) {
  const results: (ColdResult & { finalPath: string })[] = [];
  let current = state;
  for (const { name, path } of pages) {
    await new Promise((resolve) => setTimeout(resolve, COLD_MINUTES * 60_000));
    const measured = await visits(browser, current, path, false);
    current = measured.state;
    const { first, timings: warm, finalPath, viewer, requestId } = measured;
    results.push({ name, path, first, warm, viewer, requestId, finalPath });
    console.log(
      `${name} ${path} → ${finalPath}: ${JSON.stringify(first)} / ${JSON.stringify(warm)}`,
    );
  }
  const date = new Date().toISOString().slice(0, 10);
  save(
    `${date}-froid`,
    [
      `# Mesure à froid du ${date} (${process.env.E2E_BASE_URL}, en ms)`,
      "",
      `1re visite : une seule par page, après ${COLD_MINUTES} min sans visite du script. À chaud : médiane des ${VISITS} visites suivantes. Serveur endormi ou non : à vérifier avec le numéro de requête (docs/performance.md).`,
      "",
      renderColdTable(results),
      ...redirections(results),
    ],
    { results },
  );
}

/**
 * PERF_ACTIVE=1: the player has played every finished event (a podium copied from an existing
 * scored prediction, with its points) and joined the big « Ligue volume » when it exists
 * (docs/performance.md, volume load). Without it, Profil and Mes pronos are measured for a new
 * player, at their best. The lock trigger is off for this one statement only: the events are over.
 */
function activePlayerSql(email: string) {
  return `begin;
alter table predictions disable trigger trg_prediction_lock;
create temp table active_picks on commit drop as
select u.id as user_id, pr.event_id, pr.competition_id, pr.p1, pr.p2, pr.p3, se.points, se.detail
from auth.users u
cross join (select id from events where status = 'finished') e
cross join lateral (
  select x.* from predictions x
  where x.event_id = e.id and x.p1 is not null and x.p2 is not null and x.p3 is not null
    and x.m1 is null
    and exists (select 1 from score_events s where s.user_id = x.user_id and s.event_id = x.event_id
                and s.source = 'prediction')
  order by x.id limit 1
) pr
join score_events se on se.user_id = pr.user_id and se.event_id = pr.event_id and se.source = 'prediction'
where u.email = '${email}';
insert into predictions (user_id, event_id, competition_id, p1, p2, p3, points_awarded)
select user_id, event_id, competition_id, p1, p2, p3, points from active_picks;
insert into score_events (user_id, event_id, competition_id, source, points, reason, detail)
select user_id, event_id, competition_id, 'prediction', points, 'prediction', detail from active_picks;
insert into league_members (league_id, user_id)
select l.id, u.id from leagues l, auth.users u
where l.name = 'Ligue volume' and u.email = '${email}' on conflict do nothing;
alter table predictions enable trigger trg_prediction_lock;
commit;`;
}

type StorageState = Awaited<ReturnType<BrowserContext["storageState"]>>;

/** The pages of the issue; the event and the league are found in the app itself. */
async function mainPages(browser: Browser, state: BrowserContextOptions["storageState"]) {
  const context = await browser.newContext({ storageState: state });
  const page = await context.newPage();
  const firstLink = async (path: string, pattern: RegExp) => {
    await goToTheApp(page, path);
    const hrefs = await page
      .locator("a[href]")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
    return hrefs.find((href) => pattern.test(href)) ?? null;
  };
  const event = await firstLink("/competitions", /^\/epreuves\/[^/?#]+$/);
  const league = withPlayer ? await firstLink("/ligues", /^\/ligues\/[0-9a-f-]{36}$/) : null;
  await context.close();
  return [
    { name: "Accueil", path: "/" },
    { name: "Compétitions", path: "/competitions" },
    { name: "Épreuve", path: event },
    { name: "Ligues", path: "/ligues" },
    { name: "Une ligue", path: league },
    { name: "Classement", path: "/classement" },
    { name: "Mes pronos", path: "/mes-pronos" },
    { name: "Profil", path: "/profil" },
    { name: "Communauté", path: "/communaute" },
    { name: "Manager", path: "/manager" },
    { name: "Une ligue Manager", path: MANAGER_DEMO_LEAGUE },
  ]
    .filter((p): p is { name: string; path: string } => p.path !== null)
    .filter((p) => only.length === 0 || only.includes(p.name));
}

/**
 * Vercel answers a burst of visits from one machine with its « Security Checkpoint » (403):
 * measuring that page would time Vercel, not the app. The firewall rule on the pre-production
 * project (docs/performance.md) or VERCEL_AUTOMATION_BYPASS_SECRET keeps it away; if it still shows
 * up, the visit waits a minute and starts again, and the run stops after 5 tries.
 */
async function goToTheApp(page: Page, path: string) {
  for (let attempt = 1; ; attempt++) {
    const response = await page.goto(path, { waitUntil: "load", timeout: 120_000 });
    const blocked =
      response?.status() === 403 || (await page.title()) === "Vercel Security Checkpoint";
    if (!blocked) return response;
    if (attempt === 5) {
      throw new Error(
        "Vercel Security Checkpoint: add the firewall rule or VERCEL_AUTOMATION_BYPASS_SECRET (docs/performance.md)",
      );
    }
    console.warn(`Vercel Security Checkpoint on ${path} (try ${attempt}/5): waiting a minute`);
    await new Promise((resolve) => setTimeout(resolve, 60_000));
  }
}

async function visits(browser: Browser, state: StorageState, path: string, slowPhone: boolean) {
  const samples: Timings[] = [];
  const windows: Window[] = [];
  let finalPath = path;
  let first: Timings = { ttfb: null, content: null, hydrated: null };
  let viewer: string | null = null;
  let requestId: string | null = null;
  // A session renewed during a visit (after an hour) is kept for the next one.
  let cookies = state.cookies;
  for (let i = 0; i <= VISITS; i++) {
    const context = await browser.newContext({ storageState: { ...state, cookies } });
    const page = await context.newPage();
    if (slowPhone) {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: SLOW_PHONE.cpu });
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: SLOW_PHONE.latency,
        downloadThroughput: SLOW_PHONE.download,
        uploadThroughput: SLOW_PHONE.upload,
      });
    }
    await page.addInitScript(() => {
      const w = window as unknown as { __lcp?: number; __hydrated?: number };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) w.__lcp = entry.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      // The root element may not exist yet when this runs: watch the whole document.
      new MutationObserver((_, observer) => {
        if (document.documentElement?.dataset.hydrated === "1") {
          w.__hydrated = performance.now();
          observer.disconnect();
        }
      }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-hydrated"] });
    });
    const start = new Date().toISOString();
    const response = await goToTheApp(page, path);
    await page
      .waitForFunction(() => document.documentElement.dataset.hydrated === "1", undefined, {
        timeout: 60_000,
      })
      .catch(() => undefined);
    await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => undefined);
    const timings = await page.evaluate(() => {
      const w = window as unknown as { __lcp?: number; __hydrated?: number };
      // The navigation entry of the page shown, after any redirect.
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      return {
        ttfb: nav?.responseStart ?? null,
        content: w.__lcp ?? null,
        hydrated: w.__hydrated ?? null,
      };
    });
    finalPath = new URL(page.url()).pathname;
    cookies = (await context.storageState()).cookies;
    await context.close();
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    if (i === 0) {
      first = timings;
      const headers = response?.headers() ?? {};
      viewer = headers["x-ftp-viewer"] ?? null;
      requestId = headers["x-vercel-id"]?.split("::").pop() ?? null;
      continue;
    }
    samples.push(timings);
    windows.push({ start, end: new Date(Date.now() - 1_000).toISOString() });
  }
  const pick = (key: keyof Timings) =>
    median(samples.map((s) => s[key]).filter((v): v is number => v !== null));
  return {
    timings: { ttfb: pick("ttfb"), content: pick("content"), hydrated: pick("hydrated") },
    first,
    viewer,
    requestId,
    windows,
    finalPath,
    state: { ...state, cookies },
  };
}

function writeReport(
  results: (PageResult & { finalPath: string })[],
  paths: Record<string, { path: string; n: number }[]>,
  advisors: Awaited<ReturnType<typeof performanceAdvisors>>,
  queries: ReturnType<typeof slowestQueries>,
) {
  const date = new Date().toISOString().slice(0, 10);
  const lines = [
    `# Mesure du ${date} (${process.env.E2E_BASE_URL}, ${VISITS} visites par page, médianes en ms)`,
    "",
    renderTable(results),
    "",
    `Les plus lentes sur téléphone lent : ${slowest(results)
      .map((r) => r.name)
      .join(", ")}.`,
    ...redirections(results),
    "",
    "## Requêtes Supabase les plus fréquentes par page",
    "",
    ...Object.entries(paths).flatMap(([name, rows]) => [
      `- ${name} : ${rows.map((r) => `\`${r.path}\` ×${r.n}`).join(", ")}`,
    ]),
    "",
    "## Conseillers de performance Supabase",
    "",
    ...(advisors ?? []).map((a) => `- ${a.level} · ${a.name} : ${a.detail}`),
    "",
    "## Requêtes les plus coûteuses (pg_stat_statements)",
    "",
    ...(queries ?? []).map(
      (q) =>
        `- ${q.total_ms} ms au total, ${q.calls} appels, ${q.mean_ms} ms en moyenne : \`${q.query}\``,
    ),
  ];
  save(date, lines, { results, paths, advisors, queries });
}

function redirections(results: { name: string; path: string; finalPath: string }[]): string[] {
  const redirected = results.filter((r) => r.finalPath !== r.path.split("?")[0]);
  if (!redirected.length) return [];
  return [
    "",
    `Redirigées : ${redirected.map((r) => `${r.name} → \`${r.finalPath}\``).join(", ")}.`,
  ];
}

function save(name: string, lines: string[], data: unknown) {
  const dir = "perf-results";
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.md`), `${lines.join("\n")}\n`);
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(data, null, 2));
  console.log(lines.join("\n"));
}
