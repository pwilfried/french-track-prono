import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { adminMenu, passSecondFactor } from "./admin";
import { deleteCompetition } from "./competitions";
import { newPlayer, signIn, signUp } from "./players";

const markExact = () => sql("select value from scoring_rules where key = 'mark_exact'");

/** The value before the test and a competition of its own, already locked: it keeps its scale. */
let before: string;
let locked: string;

test.beforeEach(() => {
  before = markExact();
  locked = `bareme-${Date.now()}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${locked}', 'Test ${locked}', current_date, current_date)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${locked}-100m', '100 m', 'F', now() - interval '1 hour', now() - interval '1 hour'
    from c`);
});

test.afterEach(() => {
  sql(`update scoring_rules set value = ${before} where key = 'mark_exact'`);
  deleteCompetition(locked);
});

test("an admin tries out a change of the scale, checks it, saves it and undoes it", async ({
  page,
}) => {
  const player = newPlayer("bareme");
  await page.goto("/epreuves/f-100m");
  await page.locator("main").getByRole("link", { name: "Se connecter", exact: true }).click();
  await signUp(page, player);
  await page.waitForURL(/\/epreuves\/f-100m$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);

  // An admin may browse the player side: the header leads back to the back-office.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("banner").getByRole("link", { name: "Back-office" }).click();
  await expect(page).toHaveURL(/\/admin\/tableau-de-bord$/);
  // The dashboard greets the admin and leads to the evening to enter (#1292).
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Salut ${player.pseudo}`);
  await expect(page.getByRole("link", { name: "Saisir la soirée" })).toHaveAttribute(
    "href",
    "/admin",
  );
  await expect(page.getByRole("heading", { name: "Prochaine compétition" })).toBeVisible();
  // The game pulse is counted in the database (#1293), with no chart of the sign-ups.
  await expect(page.getByRole("heading", { name: "Pouls du jeu" })).toBeVisible();
  await expect(page.getByText("Nouveaux cette semaine")).toBeVisible();
  // Every section of the back-office is one tap away, as on the board.
  // On a phone, the menu is a drop-down that names the current section.
  await expect(adminMenu(page).locator("summary")).toHaveText("À faire");
  await adminMenu(page).locator("summary").click();
  // Ten entries, 11 with « Outils de test »: the e2e app plays pre-production (#637,
  // playwright.config.ts). Each link is named after its entry (#950, #2308).
  const sections = [
    "À faire",
    "Compétitions",
    "Athlètes",
    "Joueurs",
    "Ligues",
    "Manager",
    "Messages",
    "Boîte à idées",
    "Règles du jeu",
    "Administration",
    "Outils de test",
  ];
  await expect(adminMenu(page).getByRole("link")).toHaveCount(sections.length);
  for (const name of sections) {
    await expect(adminMenu(page).getByRole("link", { name, exact: true })).toBeVisible();
  }
  // The pages an entry gathers are its tabs: three or four at most, never two rows.
  await adminMenu(page).getByRole("link", { name: "Messages", exact: true }).click();
  await expect(page.getByRole("tab")).toHaveText(["Annonces", "Sondages", "Push", "Anecdotes"]);
  // The back-office has its own interface: no player navigation, and a way to the site.
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Annonces" }).waitFor();
  await adminMenu(page).locator("summary").click();
  await adminMenu(page).getByRole("link", { name: "Règles du jeu", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Barème");
  const after = Number(before) + 1;
  const main = page.locator("main");
  const row = main.getByRole("listitem").filter({ hasText: "Perf dans la tolérance" });
  await row.getByRole("button", { name: "Augmenter : Perf dans la tolérance" }).click();
  await expect(row).toContainText(`avant ${before}`);
  await expect(main.getByText("changement à vérifier")).toBeVisible();
  // The simulator follows, on the example that has such a mark.
  const simulator = main.getByRole("region", { name: "Simulateur" });
  await expect(simulator).toContainText("Cet exemple n'est pas touché");
  await simulator.getByRole("button", { name: "Changer l'exemple" }).click();
  await simulator.getByRole("button", { name: "Changer l'exemple" }).click();
  await expect(simulator).toContainText("perf dans la tolérance");
  await expect(simulator).not.toContainText("Cet exemple n'est pas touché");
  expect(markExact()).toBe(before);

  // The review: before and after, the replay, when it starts. Going back keeps the change.
  await main.getByRole("link", { name: "Vérifier" }).click();
  await expect(page).toHaveURL(/\/admin\/bareme\/verifier\?mark_exact=/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1 changement");
  await expect(
    page.getByRole("heading", { name: /^Rejoué sur la dernière compétition/ }),
  ).toBeVisible();
  await main.getByRole("link", { name: "Barème" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Barème");
  await expect(row).toContainText(`avant ${before}`);
  await main.getByRole("link", { name: "Vérifier" }).click();
  await expect(page.getByRole("radio", { name: /À la prochaine compétition/ })).toBeChecked();
  // No announcement: the other tests share the players' home.
  await page.getByRole("switch", { name: "Prévenir les joueurs" }).click();
  await page.getByRole("button", { name: /^Enregistrer/ }).click();
  await expect(main.getByText("Avant et après sont notés dans l'Historique.")).toBeVisible();
  expect(markExact()).toBe(String(after));
  const savedPage = page.url();

  // The players learn it before it starts: the locked competitions keep the scale they had.
  await page.goto("/regles");
  const planned = main.getByText(/^À partir de .*perf dans la tolérance/);
  await expect(planned).toContainText(new RegExp(`${after}\\spts? au lieu de ${before}\\spts?`));

  await page.goto(savedPage);
  await main.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(main.getByText("Changement annulé : l'ancien barème est de retour.")).toBeVisible();
  expect(markExact()).toBe(before);
  await page.goto("/regles");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comment jouer");
  await expect(planned).toHaveCount(0);

  // A value out of its bounds in the address is no change to review.
  await page.goto("/admin/bareme/verifier?mark_exact=99");
  await expect(page).toHaveURL(/\/admin\/bareme$/);

  await page.getByRole("link", { name: "Voir le site" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("banner").getByRole("link", { name: "Back-office" }).click();

  // Signing in again leads an admin to the home page, like everyone (decision of 11 Nov 2026)…
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/connexion");
  await signIn(page, player.email);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // …unless they asked for a back-office page.
  await page.getByRole("banner").getByRole("link", { name: "Back-office" }).click();
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto(`/connexion?next=${encodeURIComponent("/admin/bareme")}`);
  await signIn(page, player.email);
  // A new session: the app's code comes first (#1296), then the back-office.
  await expect(page).toHaveURL(/\/admin\/securite$/);
  await passSecondFactor(page);
  await page.goto("/admin/bareme");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Barème");
});
