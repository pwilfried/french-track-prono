import { expect, mainOf, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { clearMailbox, latestCodeFromMailbox } from "../src/infra/contract/mailbox";
import { defaultCompetitionSlug } from "./competitions";
import { newPlayer, signUp } from "./players";

// The only test that sends a real sign-in e-mail on pre-production (#793): the others sign up with
// signUp.
test("a visitor taps « Faire mon premier prono », signs up and lands on the first open final", async ({
  page,
}) => {
  // The first final still open of the default competition (run `npm run db:open-events` first).
  const slug = sql(
    `select e.slug from events e join competitions c on c.id = e.competition_id
     where c.slug = '${defaultCompetitionSlug()}' and e.round = 'final' and e.lock_at > now()
     order by e.starts_at, e.slug limit 1`,
  );
  expect(slug, "no open final: run npm run db:open-events").not.toBe("");
  const player = newPlayer("signup");
  await clearMailbox(player.email);
  await page.goto("/");
  await page.getByRole("link", { name: "Faire mon premier prono" }).click();
  await page.waitForURL(/\/connexion/);
  // The page says it signs up too, and keeps the event in view, named from the database.
  const [discipline, gender] = sql(
    `select discipline || '|' || gender from events where slug = '${slug}'`,
  ).split("|");
  const genderName = { F: "femmes", M: "hommes", X: "mixte" }[gender];
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Entre dans le jeu");
  await expect(page.getByRole("note")).toHaveText(
    `Ton podium du ${discipline} ${genderName} t'attend. Encore une minute et tu le poses.`,
  );
  // The tap can land before the form is interactive (preprod is slower): send again until it holds.
  await expect(async () => {
    await page.getByLabel("Ton e-mail").fill(player.email);
    await page.getByRole("button", { name: "Recevoir mon code" }).click({ timeout: 4_000 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Regarde tes e-mails", {
      timeout: 8_000,
    });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByText(player.email)).toBeVisible();
  const code = page.getByLabel(/code/i);
  await expect(code).toHaveAttribute("inputmode", "numeric");
  await expect(code).toHaveAttribute("autocomplete", "one-time-code");
  const received = await latestCodeFromMailbox(player.email);
  // Enter tries the code: « Autre e-mail », shown first, must not take the default submission.
  await code.fill(received === "000000" ? "111111" : "000000");
  await code.press("Enter");
  await expect(page.getByText("Code incorrect ou expiré.", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Regarde tes e-mails");

  // The right code signs in.
  await code.fill(received);
  await code.press("Enter");
  await page.waitForURL(/\/bienvenue/);

  // The express profile (#539): a pseudo, a bib and the age box, nothing else.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bienvenue !");
  await expect(page.getByText("Choisis comment les autres joueurs te verront.")).toBeVisible();
  await expect(page.getByLabel("Cherche ton club")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Femme" })).toHaveCount(0);
  await expect(
    page.getByText("Ton club et tes disciplines : plus tard, depuis ton profil."),
  ).toBeVisible();
  await page.getByLabel("Ton pseudo").fill(player.pseudo);
  await page.getByLabel("Numéro", { exact: true }).fill("42");
  await page
    .locator("label", { has: page.getByRole("radio", { name: "Rouge", exact: true }) })
    .click();
  await expect(page.getByRole("img", { name: "Lièvre en maillot, dossard 42" })).toBeVisible();
  // Two boxes to tick (#1341): the button waits for both, and says so.
  const start = page.getByRole("button", { name: "C'est parti : mon premier prono" });
  await expect(page.getByText("Coche les deux cases pour continuer.")).toBeVisible();
  await page.getByRole("checkbox", { name: /15 ans/ }).check();
  await expect(start).toBeDisabled();
  await expect(
    page.getByRole("link", { name: "conditions d'utilisation (nouvel onglet)" }),
  ).toHaveAttribute("href", "/conditions-utilisation");
  await page.getByRole("checkbox", { name: /j'accepte les conditions/ }).check();
  await expect(page.getByText("Coche les deux cases pour continuer.")).toHaveCount(0);
  await start.click();
  // The welcome tour (#1340) ends on the event the player came from.
  await page.waitForURL(/\/visite\?/);
  await page.getByRole("button", { name: "Passer la visite" }).waitFor();
  for (let card = 1; card < 5; card++) await page.getByRole("button", { name: "Suivant" }).click();
  await page.getByRole("button", { name: "Faire mon premier prono" }).click();
  await page.waitForURL(new RegExp(`/epreuves/${slug}$`));

  const profile = `(select id from profiles where pseudo = '${player.pseudo}')`;
  expect(sql(`select bib_number || ' ' || bib_color from profiles where id = ${profile}`)).toBe(
    "42 red",
  );
  // Nothing private is asked at sign-up: only the tour's marker is kept.
  expect(
    sql(`select count(*) from player_details where profile_id = ${profile}
         and (sex is not null or disciplines <> '{}')`),
  ).toBe("0");
  // The proof of the consent is kept, one row per text (#1341).
  expect(
    sql(`select string_agg(kind, ',' order by kind) from consents where user_id = ${profile}`),
  ).toBe("privacy,terms");
});

test("a new player without an event to go back to lands on the home", async ({ page }) => {
  const player = newPlayer("home");
  await page.goto("/connexion");
  await signUp(page, player);
  await expect(page).toHaveURL(/\/$/);

  // Back after a full load: the home, not the old redirect to the welcome page, which looped (#3041).
  await page.goto("/regles");
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("a return address written twice still shows the sign-in page", async ({ page }) => {
  const response = await page.goto("/connexion?next=/a&next=/b");

  expect(response?.status()).toBe(200);
  await expect(page.getByLabel("Ton e-mail")).toBeVisible();
});

test("sex, disciplines and club are filled in later from « Modifier mon profil »", async ({
  page,
}) => {
  const player = newPlayer("details");
  await page.goto("/profil");
  await page.waitForURL(/\/connexion/);
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);

  await page.goto("/profil/modifier");
  // The private box is folded by default.
  await page.getByRole("button", { name: /Privé : sexe et disciplines/ }).click();
  await page.locator("label", { hasText: "Femme" }).click();
  await page.locator("label", { hasText: /^100 m$/ }).click();
  await page.locator("label", { hasText: /^200 m$/ }).click();
  await page.getByLabel("Cherche ton club").fill("fictivil");
  await page.getByRole("button", { name: /Foulées de Fictiville/ }).click();
  await expect(page.getByRole("button", { name: "Changer" })).toBeVisible();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForURL(/\/profil\?enregistre=1$/);

  const profile = `(select id from profiles where pseudo = '${player.pseudo}')`;
  expect(sql(`select sex from player_details where profile_id = ${profile}`)).toBe("F");
  expect(
    sql(`select array_to_string(array(select unnest(disciplines) order by 1), ',')
         from player_details where profile_id = ${profile}`),
  ).toBe("100 m,200 m");
  expect(
    sql(`select c.name from profiles p join clubs c on c.id = p.club_id where p.id = ${profile}`),
  ).toBe("Foulées de Fictiville");
});

test("a club missing from the list is typed and waits for validation", async ({ page }) => {
  const player = newPlayer("club");
  await page.goto("/profil");
  await page.waitForURL(/\/connexion/);
  // No event behind this sign-in: no reminder.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Entre dans le jeu");
  await expect(page.getByRole("note")).toHaveCount(0);
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);

  // The club is no longer asked at sign-up (#539): it is added from « Modifier mon profil ».
  await page.goto("/profil/modifier");
  await page.getByRole("button", { name: "Mon club n'est pas dans la liste" }).click();
  await page.getByLabel("Nom de ton club").fill("Club Officiel FFA");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(mainOf(page).getByRole("alert")).toContainText("nom de club");

  const club = `Les Foulées ${player.pseudo.slice(-6)}`;
  await page.getByLabel("Nom de ton club").fill(club);
  await page.getByLabel("Ville du club").fill("Nulle-Part");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForURL(/\/profil\?enregistre=1$/);

  expect(
    sql(`select c.validated from profiles p join clubs c on c.id = p.club_id
         where p.pseudo = '${player.pseudo}'`),
  ).toBe("f");
});
