import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { comingCompetition, deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

test("the creator picks the 5 jokers of a private league and changes them until the first lock (#2043)", async ({
  browser,
}) => {
  const owner = newPlayer("jchoice");
  const friend = newPlayer("jfriend");
  const competition = comingCompetition(`e2e-jchoice-${Date.now() % 1000000}`);
  const page = await (await browser.newContext()).newPage();
  const friendPage = await (await browser.newContext()).newPage();
  await page.setViewportSize({ width: 390, height: 844 });

  try {
    await page.goto(`/ligues/creer?competition=${competition}`);
    await signUp(page, owner);
    await page.waitForURL(/\/ligues\/creer/);
    await page.getByLabel("Nom de la ligue").fill("Chaos E2E");

    // Folded on arrival, « Classique » chosen; « Chaos » in one tap.
    const jokers = page.getByRole("region", { name: "Les jokers de la ligue" });
    await expect(jokers.getByRole("button", { name: /Classique/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(jokers.getByRole("checkbox")).toHaveCount(0);
    await jokers.getByRole("button", { name: /Chaos/ }).click();
    await expect(jokers.getByRole("button", { name: /Chaos/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Unfolded: a sixth card is refused on the card; with 4, the button says what is missing.
    await jokers.getByRole("button", { name: "Voir et changer les cartes" }).click();
    await jokers.getByRole("checkbox", { name: /Filet/ }).click();
    await expect(jokers.getByRole("alert")).toHaveText(
      "Tes 5 places sont prises : retire d'abord une carte.",
    );
    await jokers.getByRole("checkbox", { name: /Chrono/ }).click();
    await expect(page.getByRole("button", { name: "Choisis encore 1 carte" })).toBeDisabled();
    await jokers.getByRole("checkbox", { name: /Chrono/ }).click();
    await page.getByRole("button", { name: "Créer la ligue" }).click();
    await expect(page.getByText("Ligue créée", { exact: true })).toBeVisible();
    const leagueUrl = page.url().split("?")[0]!;
    const code = (
      await page
        .locator("p")
        .getByText(/^[A-Z0-9]{3} ?[A-Z0-9]{3}$/)
        .innerText()
    ).replace(/\s/g, "");

    // The friend sees the league's jokers before joining, then the same cards, without the button.
    await friendPage.goto(`/rejoindre/${code}`);
    await signUp(friendPage, friend);
    await friendPage.waitForURL(new RegExp(`/rejoindre/${code}$`));
    const invite = friendPage.getByRole("region", { name: "Ligue Chaos, 5 jokers" });
    await expect(invite.getByText("Sabotage", { exact: true })).toBeVisible();
    await friendPage.getByRole("button", { name: "Rejoindre la ligue" }).click();
    await friendPage.waitForURL((url) => url.href.startsWith(leagueUrl));
    await friendPage.goto(`${leagueUrl}?onglet=jokers`);
    await expect(
      friendPage.locator("main").getByRole("button", { name: /Sabotage/ }),
    ).toBeVisible();
    await expect(friendPage.getByRole("link", { name: "Changer les jokers" })).toHaveCount(0);

    // The creator goes back to « Classique » before the first lock.
    await page.goto(`${leagueUrl}?onglet=jokers`);
    await page.getByRole("link", { name: "Changer les jokers" }).click();
    await page.waitForURL(/\/jokers$/);
    await page.getByRole("button", { name: /Classique/ }).click();
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await page.waitForURL(/onglet=jokers/);
    const main = page.locator("main");
    await expect(main.getByRole("button", { name: /Filet/ })).toBeVisible();
    await expect(main.getByRole("button", { name: /Sabotage/ })).toHaveCount(0);

    // The only event of the league locks: the choice is frozen. It locks now, not a minute ago:
    // an event locked before the competition entered the league does not count.
    sql(`update events set lock_at = now() where slug = '${competition}-100m'`);
    await page.reload();
    await expect(main.getByRole("button", { name: /Filet/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Changer les jokers" })).toHaveCount(0);
  } finally {
    deleteCompetition(competition);
  }
});
