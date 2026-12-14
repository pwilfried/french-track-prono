import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin posts FrenchTrack's podium, a player predicts, the result is in and the player sees the verdict", async ({
  browser,
}) => {
  // Four sessions and two form round-trips: slower than the default on the shared pre-production.
  test.slow();
  // An open final nobody predicted yet, the last one of the competition: the other tests take
  // the first ones (run `npm run db:open-events` first). It starts this season, Paris time: the
  // community block tells the challenges of the season only (#953).
  const slug = sql(
    `select e.slug from events e join competitions c on c.id = e.competition_id
     where c.slug = 'ultimate-championship-2026' and e.round = 'final'
       and e.lock_at > now() + interval '5 minutes'
       and not exists (select 1 from predictions p where p.event_id = e.id)
       and (select count(*) from entries en where en.event_id = e.id) >= 3
       and extract(year from e.starts_at at time zone 'Europe/Paris')
         = extract(year from now() at time zone 'Europe/Paris')
     order by e.starts_at desc limit 1`,
  );
  expect(slug, "no open event: run npm run db:open-events").not.toBe("");
  const player = newPlayer("defi");
  const admin = newPlayer("ftadmin");
  const playerPage = await (await browser.newContext()).newPage();
  const adminPage = await (await browser.newContext()).newPage();

  try {
    // The player predicts the first three athletes.
    await playerPage.goto(`/connexion?next=/epreuves/${slug}`);
    await signUp(playerPage, player);
    await playerPage.waitForURL(new RegExp(`/epreuves/${slug}$`));
    const athletes = playerPage.locator("li > button[aria-pressed]");
    for (const index of [0, 1, 2]) await athletes.nth(index).click();
    await playerPage.getByRole("button", { name: "Enregistrer mon podium" }).click();
    await expect(playerPage.getByRole("status")).toContainText("Podium enregistré");
    const [first, second, third] = ["p1", "p2", "p3"].map((step) =>
      sql(`select p.${step} from predictions p join events e on e.id = p.event_id
           join auth.users u on u.id = p.user_id
           where e.slug = '${slug}' and u.email = '${player.email}'`),
    ) as [string, string, string];

    // The admin (the FrenchTrack account) posts FrenchTrack's podium: the same athletes, upside
    // down.
    await adminPage.goto("/connexion");
    await signUp(adminPage, admin);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
    );
    await passSecondFactor(adminPage);
    await adminPage.goto(`/admin/${slug}`);
    // On the spot, in the FrenchTrack card of the checklist (#1302); it is shut while the odds
    // of the final are missing.
    const step = adminPage.locator("#frenchtrack");
    if ((await step.getAttribute("open")) === null) {
      await step.getByRole("heading", { name: "Prono FrenchTrack" }).click();
    }
    await step.getByLabel("1re place").selectOption(third);
    await step.getByLabel("2e place").selectOption(second);
    await step.getByLabel("3e place").selectOption(first);
    await step.getByRole("button", { name: "Enregistrer le prono FrenchTrack" }).click();
    await expect(adminPage).toHaveURL(new RegExp(`/admin/${slug}\\?enregistre=frenchtrack$`), {
      timeout: 60_000,
    });
    await expect(adminPage.locator("#frenchtrack").getByRole("status")).toContainText(
      "Enregistré.",
    );

    // Before the lock, the player knows FrenchTrack posted its podium, not which one.
    await playerPage.reload();
    const card = playerPage.locator("[data-challenge]");
    await expect(card.getByRole("heading", { name: "Battez FrenchTrack" })).toBeVisible();
    await expect(card).toContainText("dévoilé au verrouillage");
    await expect(card.getByRole("region", { name: "Podium de FrenchTrack" })).toHaveCount(0);

    // The event locks; the admin enters the player's podium as the result.
    sql(`update events set lock_at = now() - interval '1 second' where slug = '${slug}'`);
    const names = [first, second, third].map((id) =>
      sql(`select name from athletes where id = '${id}'`),
    );
    // The saved page may still be loading: a goto sent now is aborted (ERR_ABORTED) on pre-production.
    await adminPage.waitForLoadState("load");
    await adminPage.goto(`/admin/${slug}`);
    await adminPage.getByRole("link", { name: "Saisir la feuille de résultats" }).click();
    for (const [index, name] of names.entries()) {
      await adminPage
        .getByRole("listitem", { name, exact: true })
        .getByLabel("Place")
        .fill(`${index + 1}`);
    }
    // #1303: nothing is sent before the check, then « Envoyer ».
    await adminPage.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
    await adminPage
      .getByRole("dialog", { name: "Vérifie avant d'envoyer" })
      .getByRole("button", { name: "Envoyer" })
      .click();
    await expect(adminPage).toHaveURL(new RegExp(`/admin/${slug}\\?enregistre=1$`), {
      timeout: 60_000,
    });
    await expect(adminPage.getByText(/✓ Points calculés pour \d+ joueurs?\./)).toBeVisible();

    // The player sees both podiums, the verdict and the share of players who beat FrenchTrack:
    // 12 points against 5 (the 2nd at the right place, two athletes at the wrong one).
    await playerPage.reload();
    await expect(card.locator("[data-verdict]")).toHaveText("Tu as battu FrenchTrack");
    await expect(card.getByRole("region", { name: "Ton podium" })).toContainText("12 pts");
    await expect(card.getByRole("region", { name: "Podium de FrenchTrack" })).toContainText(
      "5 pts",
    );
    await expect(card).toContainText("100 % des joueurs ont battu FrenchTrack");
    await expect(card.getByRole("button", { name: "Partager" })).toBeVisible();

    // The community block tells the challenge, and leads to its event (#877).
    await playerPage.goto("/communaute");
    const moment = playerPage.locator(`a[href="/epreuves/${slug}"]`, {
      hasText: "Battez FrenchTrack",
    });
    await expect(moment).toContainText("100 % des joueurs ont battu FrenchTrack");
    await expect(moment).toContainText("Tu as battu FrenchTrack");
    await moment.click();
    await playerPage.waitForURL(new RegExp(`/epreuves/${slug}$`));

    // The season ranking counts the win.
    await card.getByRole("link", { name: "Qui bat FrenchTrack le plus souvent ?" }).click();
    await expect(playerPage.locator("[data-my-challenge-place]")).toContainText(
      "1 victoire sur 1 défi",
    );
  } finally {
    // The seed event goes back to being no challenge, for the next runs.
    sql(
      `delete from frenchtrack_picks where event_id = (select id from events where slug = '${slug}')`,
    );
  }
});
