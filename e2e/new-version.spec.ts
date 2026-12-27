import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { leaveOpenDuringRelease } from "./old-page";
import { newPlayer, signUp } from "./players";

test("a save from a page left open during a release says nothing was saved, then loads the new page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const player = newPlayer("version");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  await page.goto("/profil/modifier");
  await leaveOpenDuringRelease(page);

  await page.getByLabel("Pseudo", { exact: true }).fill(`Perdu ${player.pseudo.slice(-6)}`);
  await page.getByRole("button", { name: "Enregistrer" }).click();

  await expect(
    page.getByRole("heading", { name: "Une nouvelle version est en ligne" }),
  ).toBeVisible();
  await expect(page.getByText("Ta dernière action n'a pas été enregistrée.")).toBeVisible();

  // A full page load, and the save is not sent again: the form shows the pseudo still stored.
  await page.unrouteAll();
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.headers()["next-action"]) sent.push(r.url());
  });
  const loaded = page.waitForRequest((r) => r.isNavigationRequest() && r.method() === "GET");
  await page.getByRole("button", { name: "Recharger la page" }).click();
  await loaded;
  await expect(page.getByLabel("Pseudo", { exact: true })).toHaveValue(player.pseudo);
  expect(sent.filter((url) => new URL(url).pathname === "/profil/modifier")).toEqual([]);
  expect(
    sql(
      `select pseudo from profiles where id = (select id from auth.users where email = '${player.email}')`,
    ),
  ).toBe(player.pseudo);
});
