import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { comingCompetition, deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

// The layout of a real start list, invented names (#2057).
const START_LIST = `Meeting Exemple League
Start lists
100m Men
Start Time: 15:30
Lane Name Nat Date of Birth Sport Class PB SB
1 ZORVEX Quillan FRA 2004 10.47 10.72 929
2 YLDRAQ Bramwel NED 3 JUL 2003 10.40 902
110m Hurdles Men
Heat 1 Start Time: 16:55
1 XUMBERT Jeanot FRA 27 APR 1996 13.40 13.52 200
800m Men
Start Time: 18:45
4-1 WOLVRIC Brunel FRA 22 FEB 1999 1:42.43 1:43.83 11
8-1 VEXTRA Patryn (PM) POL 6 OCT 1998 1:44.16 1:45.87 42`;

test("the admin previews the program of a start list, nothing created (#2057)", async ({
  page,
}) => {
  const slug = comingCompetition(`e2e-program-pdf-${Date.now() % 1000000}`);
  const admin = newPlayer("programpdf");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
  );
  await passSecondFactor(page);

  await page.goto(`/admin/competitions/${slug}`);
  await page.getByText("Donner le PDF des listes de départ").click();
  await page.getByRole("button", { name: "Coller le texte des listes" }).click();
  await page.getByLabel("Texte des listes de départ").fill(START_LIST);
  await page.getByRole("button", { name: "Lire le texte" }).click();

  await expect(page.getByRole("heading", { name: "Lire le PDF" })).toBeVisible();
  const create = page.getByRole("button", { name: "Créer le programme" });
  await expect(create).toBeDisabled();
  await expect(page.getByText("1 meneur d'allure écarté")).toBeVisible();
  await expect(page.getByText(/1 série.*laissée de côté/)).toBeVisible();

  // The stadium's city, then the days of a two-day competition.
  await page.getByLabel("Heure du PDF").selectOption({ label: "Londres" });
  await page.getByRole("button", { name: "Oui, heure de Londres" }).click();
  await page.getByRole("button", { name: "C'est bon" }).click();
  await expect(page.getByText(/Tout est réglé/)).toBeVisible();

  // Nothing is created by the preview.
  expect(
    sql(`select count(*) from events e join competitions c on c.id = e.competition_id
    where c.slug = '${slug}'`),
  ).toBe("1");

  deleteCompetition(slug);
});
