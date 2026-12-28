import { messages } from "../src/app/messages.fr";
import { sql } from "../src/infra/contract/database";
import { comingCompetition, deleteCompetition } from "./competitions";
import { expect, type Page, requestsOutside, test } from "./fixtures";
import { joinLeagueFor, newSignedInPlayer } from "./players";

// The attacks of the v0.75.1 break check on the address a player goes back to (#2862), on every
// screen that keeps one: in the link, then in the hidden field of the form sent to the server.

/** Addresses the app refuses: the player lands on the home. */
const REFUSED = [
  "/a/%2e%2e//evil.test/x",
  "/%2E//evil.test/x",
  "/a/b/../..//evil.test/x",
  "/./\\evil.test/x",
  "/\n/evil.test/x",
  "/.\t//evil.test/x",
];
/** Encoded slashes stay part of an address of the app, which does not exist. */
const KEPT_INSIDE = ["/./%2fevil.test/x", "/a/..%2f%2fevil.test/x", "/a/../%5cevil.test/x"];
/** An ordinary address, whose search looks like an attack. */
const ORDINARY = "/athletes?q=/.//evil.test";

const isHome = (url: URL) => url.hostname !== "evil.test" && url.pathname === "/";
const isOrdinary = (url: URL) =>
  url.pathname === "/athletes" && url.searchParams.get("q") === "/.//evil.test";
/** Each address, and the page a player who carries it must land on. */
const LANDINGS = [
  ...REFUSED.map((address) => [address, isHome] as const),
  [ORDINARY, isOrdinary] as const,
];

const linkTo = (screen: string, next: string) => `${screen}next=${encodeURIComponent(next)}`;

/**
 * What a cheater sends from his own browser: the address the page had checked is replaced. Right
 * before the click: React puts its own value back when a box is ticked. The ordinary address of
 * `LANDINGS` proves that the value sent is this one.
 */
const tamper = (page: Page, field: string, value: string) =>
  page
    .locator(`input[type="hidden"][name="${field}"]`)
    .first()
    .evaluate((input: HTMLInputElement, address) => {
      input.value = address;
    }, value);

const userId = (email: string) => `(select id from auth.users where email = '${email}')`;

for (const screen of ["/connexion?", "/visite?", "/bienvenue?", "/nouvelles-regles?"]) {
  test(`${screen.slice(0, -1)} sends a signed-in player on, never to another site`, async ({
    page,
  }) => {
    await newSignedInPlayer(page, "next-link");
    const outside = requestsOutside(page);

    for (const next of REFUSED) {
      await page.goto(linkTo(screen, next));
      await expect(page, next).toHaveURL(isHome);
    }
    for (const next of KEPT_INSIDE) {
      await page.goto(linkTo(screen, next));
      await expect(page, next).toHaveURL((url) => url.pathname.endsWith("evil.test/x"));
    }
    await page.goto(linkTo(screen, ORDINARY));
    await expect(page).toHaveURL(isOrdinary);
    expect(outside).toEqual([]);
  });
}

test("accepting the new rules with a tampered address never leads to another site", async ({
  page,
}) => {
  const { email } = await newSignedInPlayer(page, "next-rules");
  const outside = requestsOutside(page);

  for (const [next, lands] of LANDINGS) {
    sql(`delete from consents where user_id = ${userId(email)}`, { idempotent: true });
    await page.goto("/nouvelles-regles");
    await page.getByRole("checkbox", { name: messages.consent.rulesChanged.accept }).check();
    await tamper(page, "next", next);
    await page.getByRole("button", { name: messages.consent.rulesChanged.submit }).click();
    await expect(page, next).toHaveURL(lands);
  }
  expect(outside).toEqual([]);
});

test("leaving the welcome tour with a tampered address never leads to another site", async ({
  page,
}) => {
  await newSignedInPlayer(page, "next-tour");
  const outside = requestsOutside(page);

  for (const [to, lands] of LANDINGS) {
    await page.goto("/visite?revoir=1");
    await tamper(page, "to", to);
    await page.getByRole("button", { name: "Passer la visite" }).click();
    await expect(page, to).toHaveURL(lands);
  }
  expect(outside).toEqual([]);
});

test("a newcomer whose address was tampered with still ends on the home", async ({ page }) => {
  const { email, pseudo } = await newSignedInPlayer(page, "next-welcome");
  const outside = requestsOutside(page);

  for (const [next, lands] of [LANDINGS[0]!, LANDINGS.at(-1)!]) {
    // Signed in without a profile, as after a first sign-in.
    sql(`delete from consents where user_id = ${userId(email)}`, { idempotent: true });
    sql(`delete from profiles where id = ${userId(email)}`, { idempotent: true });
    await page.goto("/bienvenue");
    await page.getByLabel("Ton pseudo").fill(pseudo);
    await page.getByRole("checkbox", { name: /15 ans/ }).check();
    await page.getByRole("checkbox", { name: /j'accepte les conditions/ }).check();
    await tamper(page, "next", next);
    await page.getByRole("button", { name: "C'est parti : mon premier prono" }).click();
    await page.waitForURL(/\/visite\?/);
    await page.getByRole("button", { name: "Passer la visite" }).click();
    await expect(page, next).toHaveURL(lands);
  }
  expect(outside).toEqual([]);
});

test.describe("adding a competition to a league from an event", () => {
  const tag = `e2e-next-${Date.now() % 1000000}`;
  const [counted, added] = [`${tag}-a`, `${tag}-b`];

  test.afterEach(() => {
    deleteCompetition(counted);
    deleteCompetition(added);
  });

  test("goes back to the event, never to another site", async ({ page }) => {
    comingCompetition(counted, 10);
    comingCompetition(added, 10);
    const { email } = await newSignedInPlayer(page, "next-league");
    joinLeagueFor(email, counted);
    const outside = requestsOutside(page);
    const event = `/epreuves/${added}-100m`;

    for (const back of [...REFUSED, null]) {
      sql(
        `delete from league_competitions
         where competition_id = (select id from competitions where slug = '${added}')`,
        { idempotent: true },
      );
      await page.goto(event);
      if (back) await tamper(page, "back", back);
      await page.getByRole("button", { name: messages.prediction.leagueAdd("Ligue E2E") }).click();
      if (back) await expect(page, back).toHaveURL(isHome);
      else {
        await expect(
          page.getByRole("button", { name: messages.prediction.leagueAdd("Ligue E2E") }),
        ).toHaveCount(0);
        await expect(page).toHaveURL((url) => url.pathname === event);
      }
    }
    expect(outside).toEqual([]);
  });
});
