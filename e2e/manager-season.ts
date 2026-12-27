import type { Locator } from "@playwright/test";

import { test as base, type Page } from "./fixtures";

import { sql } from "../src/infra/contract/database";

/**
 * The season competitions of one test (#1361): its own, far ahead, never shared. A Manager league
 * is created on at least 6 of them (#644). On pre-production, whose database is never reset,
 * shared ones stayed from a pass to the next one, moved into the past by a test, then shown to the
 * players (#1339).
 */
export interface Season {
  /** « Saison Manager <tag> »: the competitions are « <name> 1 » to « <name> 10 ». */
  name: string;
  /** Their ids, first one first. */
  ids: string[];
}

/**
 * Creates the 10 competitions of a season, eligible for the Manager (SQL), one week apart from 60
 * days ahead: in the future whatever the day of the run. Their slugs start with « test- », which
 * ci/preprod/cleanup-e2e.sql deletes, should a run stop before the test's own clean-up.
 */
export function createSeason(): Season {
  const tag = Date.now().toString(36);
  const name = `Saison Manager ${tag}`;
  const ids = sql(`
    with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      select 'test-mseason-${tag}-' || n, '${name} ' || n,
             current_date + 53 + 7 * n, current_date + 53 + 7 * n
      from generate_series(1, 10) n
      returning id, starts_on
    ), e as (
      insert into manager_competitions (competition_id) select id from c
    )
    select string_agg(id::text, ',' order by starts_on) from c`).split(",");
  return { name, ids };
}

/**
 * Deletes a season (SQL): the Manager leagues created on it, then its competitions, with their
 * events and their eligibility.
 */
export function deleteSeason(season: Season): void {
  const ids = `array['${season.ids.join("','")}']::uuid[]`;
  sql(`delete from manager_leagues where competition_ids && ${ids}`, { idempotent: true });
  sql(`delete from competitions where id = any(${ids})`, { idempotent: true });
}

/**
 * The Playwright test with a `season` of its own (createSeason), made before the test and deleted
 * after it, failed or not. Made before the creation page loads: it lists them.
 */
export const test = base.extend<{ season: Season }>({
  // `provide`, not `use`: the React hooks rule would take it for a hook.
  season: async ({}, provide) => {
    const season = createSeason();
    try {
      await provide(season);
    } finally {
      deleteSeason(season);
    }
  },
});

/**
 * Ticks the first `count` competitions of the season on the creation page (« Saison Manager <tag>
 * 1 » …). The picker opens the first two months only: a search opens them all (#663), then is
 * cleared.
 */
export async function chooseSeason(page: Page, season: Season, count = 6): Promise<void> {
  const search = page.getByRole("searchbox", { name: "Rechercher une compétition" });
  await search.fill(season.name);
  for (let n = 1; n <= count; n += 1) {
    await page.getByRole("checkbox", { name: new RegExp(`^${season.name} ${n}( |$)`) }).check();
  }
  await search.fill("");
}

/**
 * Picks the number of players of a Manager league (#2100). The radio is hidden under its tile: a
 * click on the radio itself is caught by the tile or the sticky header, so the tile is tapped, as a
 * player does.
 */
export async function choosePlayers(scope: Page | Locator, players: number): Promise<void> {
  // A `has` locator is matched inside the label: it starts from the page, never from `scope`.
  const page = "page" in scope ? scope.page() : scope;
  const radio = page.getByRole("radio", { name: `${players} joueurs` });
  await scope.locator("label", { has: radio }).click();
}

/**
 * Submits the creation form and waits for the redirect to the new league. On pre-production the
 * creating action can take more than the 5 s of an assertion (cold function, #869): the wait is
 * bound by the test timeout instead.
 */
export async function createLeague(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Créer la ligue" }).click();
  await page.waitForURL(/\/manager\/[0-9a-f-]{36}$/);
}

/**
 * Rules under which a team of one athlete is compliant (#1166), to merge into a league's rules
 * (SQL): its participants may close their own mercato after one athlete won.
 */
export const ONE_ATHLETE_TEAM = JSON.stringify({
  minTeamSize: 1,
  quotas: ["sprint", "distance", "jumps", "throws"].map((family) => ({
    family,
    min: 0,
    minPerSex: 0,
    maxPerSex: 99,
  })),
});

/**
 * Adds a sprinter of the catalogue at 50 credits nobody bids on (SQL), so that the participants
 * can still recruit after a round: their mercato does not close by itself (#1166). Returns its
 * slug, to delete it at the end of the test.
 */
export function spareAthlete(tag: string): string {
  // A slug ci/preprod/cleanup-e2e.sql knows, should a test leave it behind.
  const slug = `e2e-enchere-reserve-${tag}`;
  sql(`insert into athletes (slug, name, country_code, gender, manager_price)
       values ('${slug}', 'Réserve ${tag}', 'FRA', 'M', 50)`);
  sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
       select id, '100 m', true from athletes where slug = '${slug}'`);
  return slug;
}
