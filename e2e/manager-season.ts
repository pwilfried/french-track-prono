import type { Page } from "@playwright/test";

import {
  MANAGER_SEASON_NAME,
  managerSeasonCompetitions,
  sql,
} from "../src/infra/contract/database";

/**
 * Makes the shared season competitions available (SQL): a Manager league is created on at least
 * 6 of them (#644). Call it before the creation page loads: it lists them.
 */
export function seasonReady(): void {
  managerSeasonCompetitions(10);
}

/**
 * Ticks the first `count` season competitions on the creation page (« Saison Manager 1 » …). The
 * picker opens the first two months only: a search opens them all (#663), then is cleared.
 */
export async function chooseSeason(page: Page, count = 6): Promise<void> {
  const search = page.getByRole("searchbox", { name: "Rechercher une compétition" });
  await search.fill(MANAGER_SEASON_NAME);
  for (let n = 1; n <= count; n += 1) {
    await page
      .getByRole("checkbox", { name: new RegExp(`^${MANAGER_SEASON_NAME} ${n} ·`) })
      .check();
  }
  await search.fill("");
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
  const slug = `enchere-reserve-${tag}`;
  sql(`insert into athletes (slug, name, country_code, gender, manager_price)
       values ('${slug}', 'Réserve ${tag}', 'FRA', 'M', 50)`);
  sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
       select id, '100 m', true from athletes where slug = '${slug}'`);
  return slug;
}
