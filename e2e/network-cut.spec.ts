import { expect, test, type Page } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { comingCompetition, deleteCompetition } from "./competitions";
import { joinLeagueFor, newPlayer, signUp, skipLeagueSheet } from "./players";

const LOST = "Réseau coupé : on ne sait pas si c'est enregistré. Vérifie ou réessaie.";

/** Cuts every Server Action of the page: before the server gets it, or only its answer. */
async function cutActions(page: Page, what: "request" | "answer") {
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) return route.fallback();
    if (what === "answer") await route.fetch();
    return route.abort("internetdisconnected");
  });
}

test("a podium cut by the network stays on screen with its marks, then saves", async ({ page }) => {
  const slug = sql(
    `select e.slug from events e join competitions c on c.id = e.competition_id
     where c.slug = 'ultimate-championship-2026' and e.discipline in ('400 m', '400 m haies')
       and e.round = 'final' and e.lock_at > now() + interval '5 minutes'
     order by e.starts_at limit 1`,
  );
  expect(slug, "no open race: run npm run db:open-events").not.toBe("");
  const player = newPlayer("coupure");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/connexion?next=/epreuves/${slug}`);
  await signUp(page, player);
  await page.waitForURL(new RegExp(`/epreuves/${slug}$`));
  joinLeagueFor(player.email, "ultimate-championship-2026");
  await page.reload();

  const athletes = page.locator("li > button[aria-pressed]");
  for (const index of [0, 1, 2]) await athletes.nth(index).click();
  const marks = page.getByRole("group", { name: "Tes perfs" }).getByRole("textbox");
  await marks.nth(0).fill("49.10");

  await cutActions(page, "request");
  const save = page.getByRole("button", { name: "Enregistrer mon podium" });
  await save.click();
  await expect(page.locator("main").getByRole("alert").filter({ hasText: LOST })).toBeVisible();
  await expect(page.getByText("Oups, la page est tombée")).toHaveCount(0);
  await expect(marks.nth(0)).toHaveValue("49.10");

  await page.unrouteAll();
  await save.click();
  await skipLeagueSheet(page);
  await expect(page.getByRole("status").filter({ hasText: "Podium enregistré" })).toBeVisible();
  expect(
    sql(`select m1 from predictions p join auth.users u on u.id = p.user_id
         where u.email = '${player.email}'`),
  ).toBe("49.10");
});

test("a league whose answer is lost keeps its form and says to check", async ({ page }) => {
  const player = newPlayer("reponse");
  const competition = comingCompetition(`e2e-coupure-${Date.now() % 1000000}`);
  const name = `Coupure ${Date.now() % 100000}`;
  await page.goto("/connexion?next=/ligues");
  await signUp(page, player);
  await page.waitForURL(/\/ligues$/);
  await page.goto(`/ligues/creer?competition=${competition}`);
  const field = page.getByLabel("Nom de la ligue");
  await field.fill(name);

  await cutActions(page, "answer");
  await page.getByRole("button", { name: "Créer la ligue" }).click();
  await expect(page.getByRole("alert").filter({ hasText: LOST })).toBeVisible();
  await expect(field).toHaveValue(name);
  // The server had it: the message rightly does not say that nothing was saved.
  expect(sql(`select count(*) from leagues where name = '${name}'`)).toBe("1");

  deleteCompetition(competition);
});
