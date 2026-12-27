import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("a new player predicts a perfect podium, the admin enters the results sheet and the player gets 12 points", async ({
  page,
}) => {
  // The longest journey: on pre-production it used the whole 120 s before its last step (#1695).
  test.slow();
  // An event still open (run `npm run db:open-events` first).
  const slug = sql(
    `select e.slug from events e join competitions c on c.id = e.competition_id
     where c.slug = 'ultimate-championship-2026' and e.lock_at > now() + interval '5 minutes'
     order by e.starts_at limit 1`,
  );
  expect(slug, "no open event: run npm run db:open-events").not.toBe("");
  const player = newPlayer("prono");
  const email = player.email;

  // Visitor on the event: the sign-in prompt comes back to it.
  await page.goto(`/epreuves/${slug}`);
  await page.locator("main").getByRole("link", { name: "Se connecter", exact: true }).click();
  await signUp(page, player);
  await page.waitForURL(new RegExp(`/epreuves/${slug}$`));

  // No league needed to predict (#375): a league is only suggested under the podium.
  await expect(page.getByRole("heading", { name: "Joue aussi avec tes amis" })).toBeVisible();

  // A first visit shows the tips above the empty podium.
  const tips = page.getByRole("region", { name: "Premier prono : astuces" });
  await expect(tips).toBeVisible();

  // Compose the podium with the first three athletes, then save from the bottom of the page:
  // the button and a notice at the top of the screen show the save where the player is (#700).
  const athletes = page.locator("li > button[aria-pressed]");
  for (const index of [0, 1, 2]) await athletes.nth(index).click();
  const save = page.getByRole("button", { name: "Enregistrer mon podium" });
  await save.scrollIntoViewIfNeeded();
  await save.click();
  await expect(page.getByRole("button", { name: "✓ Podium enregistré" })).toBeVisible();
  const notice = page.getByRole("status");
  await expect(notice).toContainText("Podium enregistré");
  await expect(notice).toBeInViewport();
  // A new change brings the button back: the winner taken off and put back.
  // The list can be reordered by the save: take the placed winner by its label, not its index.
  const winner = page.getByRole("button", { name: /placé 1er/ });
  const winnerName = (
    ((await winner.getAttribute("aria-label")) ?? "").split(", placé")[0] ?? ""
  ).trim();
  expect(winnerName).not.toBe("");
  await winner.click();
  await page.getByRole("button", { name: winnerName, exact: true }).click();
  await expect(save).toBeVisible();

  // Reopening the page shows the saved podium and its confirmation, without the tips (#493).
  await page.reload();
  await expect(page.getByText("Tu peux le modifier jusqu'au verrouillage.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^1re place : (?!vide)/ })).toBeVisible();
  await expect(tips).toHaveCount(0);

  // The event locks; saving again is refused.
  sql(`update events set lock_at = now() - interval '1 second' where slug = '${slug}'`);
  await page.getByRole("button", { name: "Enregistrer mon podium" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Trop tard");

  // The player is made admin (from SQL, as documented) and enters the same podium on the one
  // results sheet of the event: places 1 to 3 only, no click on « Calculer » (#665).
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${email}')`,
  );
  await passSecondFactor(page);
  const podium = ["p1", "p2", "p3"].map((step) =>
    sql(`select a.name from predictions p join events e on e.id = p.event_id
         join athletes a on a.id = p.${step}
         join auth.users u on u.id = p.user_id
         where e.slug = '${slug}' and u.email = '${email}'`),
  );
  await page.goto(`/admin/${slug}`);
  await page.getByRole("link", { name: "Saisir la feuille de résultats" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Feuille de résultats");
  for (const [index, name] of podium.entries()) {
    await page
      .getByRole("listitem", { name, exact: true })
      .getByLabel("Place")
      .fill(`${index + 1}`);
  }
  // #1303: nothing is sent before the check: the podium and what it gives, then « Envoyer ».
  await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
  const review = page.getByRole("dialog", { name: "Vérifie avant d'envoyer" });
  await expect(review.getByRole("list", { name: "Podium" }).getByRole("listitem")).toHaveText(
    podium.map((name) => new RegExp(name)),
  );
  await expect(review.getByText("podiums parfaits")).toBeVisible();
  expect(
    sql(`select count(*) from results r join events e on e.id = r.event_id
              where e.slug = '${slug}'`),
  ).toBe("0");
  await review.getByRole("button", { name: "Envoyer" }).click();

  // Back on the event: the points are already computed.
  // The action redirects on the client: wait for the URL, not for a « load » event (#840).
  await expect(page).toHaveURL(new RegExp(`/admin/${slug}\\?enregistre=1$`), { timeout: 60_000 });
  await expect(page.getByText(/Points calculés pour \d+ joueurs?\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Recalculer" })).toBeVisible();

  // The admin log keeps the sheet and the computation, by the player.
  await page.goto("/admin/historique");
  const log = page.getByRole("list", { name: "Actions" }).getByRole("listitem");
  await expect(log.filter({ hasText: "Points calculés" }).first()).toContainText(player.pseudo);
  await expect(log.filter({ hasText: "Feuille de résultats saisie" }).first()).toContainText(
    player.pseudo,
  );
  // Back to a player to look at the public pages as they see them.
  sql(
    `update profiles set is_admin = false where id = (select id from auth.users where email = '${player.email}')`,
  );
  // « Mes pronos » › « Corrigés » (#1347), the event's competition asked for: pre-production
  // follows a demo one by default (#830).
  await page.goto("/mes-pronos?puce=corriges&competition=ultimate-championship-2026");
  const scored = page
    .locator("main li")
    .filter({ has: page.locator(`a[href="/epreuves/${slug}"]`) });
  await expect(scored).toContainText("+12 pts");
  await expect(scored).toContainText("Podium parfait");

  // On the day of the event, « Terminées » shows it with my result and my points (#488, #546,
  // #659), and the progress line counts my points.
  const day = sql(
    `select to_char((starts_at at time zone 'Europe/Paris') - interval '6 hours', 'YYYY-MM-DD')
     from events where slug = '${slug}'`,
  );
  await page.goto(`/competitions?competition=ultimate-championship-2026&jour=${day}`);
  await expect(
    page
      .getByRole("navigation", { name: "Jours de la compétition" })
      .locator('a[aria-current="date"]'),
  ).toHaveAttribute("href", new RegExp(`jour=${day}`));
  await expect(page.getByRole("region", { name: "Ma progression" })).toContainText("12 pts");
  const filters = page.getByRole("navigation", { name: "Filtrer les épreuves" });
  await filters.getByRole("link", { name: /^Terminées/ }).click();
  await expect(filters.getByRole("link", { name: /^Terminées/ })).toHaveAttribute(
    "aria-current",
    "true",
  );
  const done = page.locator(`main a[href="/epreuves/${slug}"]`);
  await expect(done).toContainText("+12 pts");
  await expect(done).toContainText("Podium parfait !");

  // The event page now shows the official podium and my result against it (#1453).
  await page.goto(`/epreuves/${slug}`);
  await expect(page.getByRole("region", { name: "Podium officiel" })).toBeVisible();
  const myResult = page.getByRole("region", { name: "Ton résultat" });
  await expect(myResult).toContainText(/\+12\spts/);
  await expect(myResult.getByText("bien placé")).toHaveCount(3);

  // The perfect podium earns the Nostradamus badge in bronze on the profile (#821), and the hare
  // celebrates it once. Its server action stores the level seen; a reload before it answers
  // aborts it (pre-production, #858), so the test waits for it.
  const seen = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname === "/profil" &&
      r.request().headers()["next-action"] !== undefined,
  );
  const celebration = page.getByRole("status").filter({ hasText: "Le lièvre a une médaille" });
  // On pre-production a read of the badges can fail once and the page then shows none (the page
  // reads them with a fallback): load it again until the celebration shows. It only stores the
  // level once shown, so a page without it can be read again.
  await expect(async () => {
    await page.goto("/profil?vue=badges");
    await expect(celebration).toContainText("Nostradamus : Bronze", { timeout: 10_000 });
  }).toPass({ timeout: 60_000, intervals: [1_000] });
  const badges = page.getByRole("region", { name: "Ta façon de jouer" });
  await expect(badges.getByRole("listitem").filter({ hasText: "Nostradamus" })).toHaveAttribute(
    "data-level",
    "bronze",
  );
  // The badges grid (#385): locked badges stay listed, and the next one is named.
  await expect(badges).toContainText("Ton prochain badge");
  // Once seen, the level is stored: the next visit does not celebrate it again.
  expect((await seen).ok()).toBe(true);
  // On pre-production the reload can land on a slow instance, or read the level before the write
  // is visible: read the page again until it shows without the celebration.
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole("region", { name: "Ta façon de jouer" })).toBeVisible({
      timeout: 8_000,
    });
    await expect(celebration).toHaveCount(0, { timeout: 3_000 });
  }).toPass({ timeout: 60_000, intervals: [1_000] });
  // The same points won an animal (#2586), announced over the profile until it is answered.
  const unlock = page.getByRole("dialog", { name: / à toi$/ });
  await unlock.getByRole("button", { name: "Garder le lièvre" }).click();
  await expect(unlock).toHaveCount(0);
  // The season tab, the default one (#1138): the band, the best shot and the season figures.
  await page.getByRole("tab", { name: "Saison" }).click();
  await page.waitForURL(/\/profil$/);
  // The band (#768): the seven families of the season with their points.
  await expect(
    page.getByRole("region", { name: "Tes familles" }).getByRole("listitem"),
  ).toHaveCount(7);
  await expect(page.getByRole("region", { name: "Ton meilleur coup" })).toContainText(
    "Podium parfait",
  );
  await expect(page.getByRole("region", { name: "Ton meilleur coup" })).toContainText("+12 pts");
  await expect(page.getByRole("region", { name: "Tes chiffres" })).toContainText(
    "podiums parfaits",
  );
  await expect(page.getByRole("group", { name: /Points cumulés : de 0 à \d+/ })).toBeVisible();

  // All my predictions live next to the game (#1347): the profile links to them, and the old
  // « Tous mes pronos » page leads to « Corrigés », its competition kept.
  await page.getByRole("link", { name: /Voir tous mes pronos/ }).click();
  await expect(page).toHaveURL(/\/mes-pronos/);
  await page.goto("/profil/pronos?competition=ultimate-championship-2026");
  await expect(page).toHaveURL(
    /\/mes-pronos\?puce=corriges&competition=ultimate-championship-2026$/,
  );
  const mine = page.locator("main").getByRole("link", { name: /\+12\spts/ });
  await expect(mine).toBeVisible();
  await expect(mine.getByText("bonne place")).toHaveCount(3);
  await mine.click();
  await page.waitForURL(new RegExp(`/epreuves/${slug}$`));
});
