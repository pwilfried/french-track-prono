import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { passSecondFactor } from "../e2e/admin";
import { deleteCompetition } from "../e2e/competitions";
import { test } from "../e2e/fixtures";
import { newPlayer, signUp } from "../e2e/players";
import { sql } from "../src/infra/contract/database";
import {
  captureLine,
  captureOrder,
  isAdminRoute,
  landedOnNotFound,
  redirectedToSecondFactor,
  routesToCapture,
  SECOND_FACTOR,
  segmentKind,
} from "./routes";

/**
 * Screenshots of the pages a pull request touches (#454), at 390 px, light and dark, signed in as
 * an invented admin on the seeded data. Writes the PNGs and a `routes.md` summary to UI_SHOTS_DIR.
 */
const out = process.env.UI_SHOTS_DIR ?? "ui-shots-out";
const base = process.env.UI_SHOTS_BASE ?? "origin/main";
const competition = process.env.COMPETITION_SLUG ?? "ultimate-championship-2026";
// ponytail: a cap, not a priority order; raise it if PRs routinely touch more pages.
const MAX_ROUTES = 8;

/** The route of the page a file of src/app belongs to: the nearest folder above it with a page. */
function routeOf(file: string): string | undefined {
  for (let dir = dirname(file); dir.startsWith("src/app"); dir = dirname(dir)) {
    if (existsSync(join(dir, "page.tsx"))) {
      const route = dir.slice("src/app".length).replace(/\/\([^)]+\)/g, "");
      return route || "/";
    }
  }
  return undefined;
}

/** The files of src/app containing the text (git grep exits 1 when none does). */
function gitGrep(text: string): string[] {
  try {
    return execFileSync("git", ["grep", "-l", "-F", text, "--", "src/app"], { encoding: "utf8" })
      .split("\n")
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** The files the PR changes, still present. */
function changedFiles(): string[] {
  return execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { encoding: "utf8" })
    .split("\n")
    .filter((f) => existsSync(f));
}

/** Every page of the back-office. */
function adminRoutes(): string[] {
  return readdirSync("src/app/admin", { recursive: true, encoding: "utf8" })
    .filter((f) => f === "page.tsx" || f.endsWith("/page.tsx"))
    .map((f) => routeOf(join("src/app/admin", f)))
    .filter((r): r is string => r !== undefined)
    .sort();
}

/** The pages touched by the diff: its app files, and the app files importing its components. */
function touchedRoutes(files: string[]): string[] {
  const appFiles = files.filter((f) => f.startsWith("src/app/"));
  for (const component of files.filter(
    (f) => /^src\/components\/.*\.tsx$/.test(f) && !f.includes(".stories."),
  )) {
    const importPath = "@/" + component.slice("src/".length).replace(/\.tsx$/, "");
    appFiles.push(...gitGrep(`"${importPath}"`));
  }
  return [...new Set(appFiles.map(routeOf).filter((r): r is string => r !== undefined))].sort();
}

const EVENING = "captures-express";
const EVENING_EVENTS = [
  { key: "100m", discipline: "100 m", gender: "F" },
  { key: "1500m", discipline: "1500 m", gender: "M" },
  { key: "longueur", discipline: "Saut en longueur", gender: "F" },
] as const;
const EVENING_PRICES = [15, 12, 10, 7, 4];

/**
 * An invented Manager express evening (#2647), complete: three events, five priced athletes each.
 * Its id. A draft, as the admin prepares it; published for the players' page, which hides drafts.
 */
function createEvening(published: boolean): string {
  const competitionId = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('${EVENING}', 'Soirée des captures', current_date + 10, current_date + 10)
    returning id`);
  const eveningId = sql(`insert into express_evenings (competition_id, budget, event_count)
    values ('${competitionId}', 30, ${EVENING_EVENTS.length}) returning id`);
  EVENING_EVENTS.forEach(({ key, discipline, gender }, i) => {
    const startsAt = `now() + interval '10 days' + interval '15 minutes' * ${i}`;
    const eventId =
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      values ('${competitionId}', '${EVENING}-${key}', '${discipline}', '${gender}',
              ${startsAt}, ${startsAt})
      returning id`);
    sql(`insert into express_events (evening_id, event_id, position)
      values ('${eveningId}', '${eventId}', ${i + 1})`);
    EVENING_PRICES.forEach((price, n) => {
      const athleteId = sql(`insert into athletes (slug, name, country_code, gender)
        values ('${EVENING}-${key}-${n + 1}', 'Athlète ${discipline} ${n + 1}', 'FRA', '${gender}')
        returning id`);
      sql(`insert into entries (event_id, athlete_id) values ('${eventId}', '${athleteId}')`);
      sql(`insert into express_prices (evening_id, event_id, athlete_id, price)
        values ('${eveningId}', '${eventId}', '${athleteId}', ${price})`);
    });
  });
  if (published)
    sql(`update express_evenings set published_at = now(),
           lock_at = (select min(starts_at) from events where competition_id = '${competitionId}')
         where id = '${eveningId}'`);
  return eveningId;
}

/** Deletes the evening, so that the pages captured next do not show its competition. */
function deleteEvening() {
  deleteCompetition(EVENING);
  sql(`delete from athletes where slug like '${EVENING}-%'`, { idempotent: true });
}

/** An example value for a dynamic segment. Undefined: the page is listed as not captured. */
function segmentValue(
  route: string,
  parent: string,
  segment: string,
  email: string,
): string | undefined {
  const league = () =>
    sql(`select l.id || ' ' || l.invite_code from leagues l join auth.users u on u.id = l.owner_id
         where u.email = '${email}'`).split(" ");
  switch (segmentKind(parent, segment)) {
    case "competition":
      return competition;
    case "event":
      return sql(`select e.slug from events e join competitions c on c.id = e.competition_id
                  where c.slug = '${competition}' order by e.lock_at limit 1`);
    case "athlete":
      return sql(`select slug from athletes order by slug limit 1`);
    case "club":
      return sql(`select id from clubs order by id limit 1`);
    case "league":
      return league()[0];
    case "invite":
      return league()[1];
    // The player of the seeded data with the most to show in their file.
    case "player":
      return sql(`select p.id from profiles p where not p.is_admin
                  order by (select count(*) from predictions r where r.user_id = p.id) desc, p.id
                  limit 1`);
    case "evening":
      deleteEvening();
      return createEvening(!isAdminRoute(route));
    default:
      return undefined;
  }
}

function resolve(route: string, email: string): string | undefined {
  const parts = route.split("/");
  for (let i = 1; i < parts.length; i++) {
    if (!parts[i].startsWith("[")) continue;
    const value = segmentValue(route, parts[i - 1], parts[i], email);
    if (!value) return undefined;
    parts[i] = value;
  }
  return parts.join("/");
}

const fileName = (route: string) =>
  route === "/" ? "accueil" : route.slice(1).replace(/[^a-z0-9]+/gi, "-");

test("screenshots of the touched pages", async ({ page }) => {
  test.setTimeout(15 * 60_000);
  mkdirSync(out, { recursive: true });
  const files = changedFiles();
  const { routes, skipped } = routesToCapture(
    files,
    touchedRoutes(files),
    adminRoutes(),
    MAX_ROUTES,
  );
  const lines: string[] = [];
  if (routes.length === 0) {
    writeFileSync(join(out, "routes.md"), "");
    return;
  }

  const admin = newPlayer("shots");
  await page.goto("/connexion");
  await signUp(page, admin);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  sql(`with u as (select id from auth.users where email = '${admin.email}'),
    l as (insert into leagues (name, owner_id) select 'Ligue des captures', id from u returning id, owner_id)
    insert into league_members (league_id, user_id, role) select id, owner_id, 'owner' from l`);

  // The back-office asks for its second factor (#1296): pass it before its pages, but after
  // capturing the second factor page itself, which then sends the admin on (#2305).
  let secondFactorPassed = false;
  for (const route of captureOrder(routes)) {
    const url = resolve(route, admin.email);
    if (!url) {
      lines.push(`- \`${route}\` : pas de valeur d'exemple pour ce segment, page non capturée.`);
      continue;
    }
    if (isAdminRoute(route) && route !== SECOND_FACTOR && !secondFactorPassed) {
      await passSecondFactor(page);
      secondFactorPassed = true;
    }
    let redirected = false;
    let notFound = false;
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const response = await page.goto(url);
      await page.waitForLoadState("networkidle");
      redirected ||= redirectedToSecondFactor(route, new URL(page.url()).pathname);
      notFound ||= landedOnNotFound(response?.status(), await page.title());
      await page.screenshot({
        path: join(out, `${fileName(route)}-${scheme}.png`),
        fullPage: true,
      });
    }
    // The capture ran on the evening made for this page: the next pages do without it.
    if (route.includes("/express/[id]")) deleteEvening();
    lines.push(captureLine(url, fileName(route), { secondFactor: redirected, notFound }));
    if (redirected) console.error(`::warning::ui-shots: ${url} ends on ${SECOND_FACTOR}`);
    if (notFound) console.error(`::warning::ui-shots: ${url} answers "not found" (404)`);
  }
  if (skipped > 0) lines.push(`- … et ${skipped} autres pages, non capturées.`);
  writeFileSync(join(out, "routes.md"), lines.join("\n") + "\n");
  // Keeps the summary readable in the job log too.
  console.log(readFileSync(join(out, "routes.md"), "utf8"));
});
