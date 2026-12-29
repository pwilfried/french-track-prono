import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { openAdminSection, passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("an admin creates a French competition, an event and its entered athletes, used by the start list", async ({
  page,
}) => {
  // Long path (sign-up, event, entries, copy): it hit the 120 s limit on the slower preprod (#1929).
  test.slow();
  const tag = `${Date.now() % 1000000}`;
  const name = `Test Élite ${tag}`;
  const slug = `test-elite-${tag}-2099`;
  const player = newPlayer("competition");
  await page.goto("/epreuves/f-100m");
  await page.locator("main").getByRole("link", { name: "Se connecter", exact: true }).click();
  await signUp(page, player);
  await page.waitForURL(/\/epreuves\/f-100m$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);

  await page.goto("/admin");
  await openAdminSection(page, "Compétitions");
  await page.getByRole("link", { name: "+ Nouvelle", exact: true }).click();
  await page.getByLabel("Française").check();
  await page.getByLabel("Nom", { exact: true }).fill(name);
  await page.getByLabel("Début").fill("2099-06-25");
  await page.getByLabel("Fin").fill("2099-06-27");
  await page.getByRole("button", { name: "Créer la compétition" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/competitions/${slug}\\?enregistre=1$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);

  // A new competition is a draft: the admin publishes it before forcing it (#1305, #1304).
  await page.getByRole("button", { name: "Publier la compétition" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Compétition publiée" })).toBeVisible();

  // The admin forces it « À la une » (#1304); the list then says so and offers to let it go.
  await page.goto("/admin/competitions");
  const card = page.getByRole("article").filter({ hasText: name });
  await card.getByRole("button", { name: "Mettre à la une" }).click();
  await expect(card.getByText("★ À la une")).toBeVisible();
  await card.getByRole("button", { name: "Revenir à l'automatique" }).click();
  await expect(card.getByRole("button", { name: "Mettre à la une" })).toBeVisible();
  await page.goto(`/admin/competitions/${slug}`);

  // Wait for the page to be interactive: the add-event form is filled right after the page loads.
  await page.waitForLoadState("networkidle");
  // An event at 20:35 Paris time.
  await page.getByLabel("Discipline").selectOption("100 m");
  await page.getByLabel("Catégorie").selectOption("F");
  await page.getByLabel("Horaire (heure de Paris)").fill("2099-06-25T20:35");
  await page.getByRole("button", { name: "Ajouter l'épreuve" }).click();
  // The list is read again from the server: on a slow pre-production it can lag behind the click.
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole("region", { name: "épreuves" })).toContainText(
      "100 m femmes · Finale",
      { timeout: 4_000 },
    );
  }).toPass({ timeout: 40_000 });

  // The « Engagés » tab lists the events of a day, one folded row each, and searches them all.
  await page.goto(`/admin/competitions/${slug}?onglet=engages`);
  await expect(page.getByRole("region", { name: "Par épreuve" })).toContainText(
    "100 m femmes · Finale",
  );
  await expect(page.getByRole("region", { name: "Par épreuve" })).toContainText("0 engagé");
  await page.getByLabel("Chercher un nom ou une épreuve").fill("zzzz");
  await page
    .getByRole("region", { name: "Par épreuve" })
    .getByRole("button", { name: "Filtrer" })
    .click();
  await expect(page.getByText("Aucun engagé ne correspond.")).toBeVisible();
  await page.goto(`/admin/competitions/${slug}`);

  // A heat without its final is flagged: players only predict finals (#296).
  await page.getByText("+ Ajouter une épreuve").click();
  await page.getByLabel("Discipline").selectOption("200 m");
  await page.getByLabel("Catégorie").selectOption("F");
  await page.getByLabel("Tour").selectOption("series");
  await page.getByLabel("Horaire (heure de Paris)").fill("2099-06-27T18:00");
  await page.getByRole("button", { name: "Ajouter l'épreuve" }).click();
  // Only the next day of the programme is open: the 27 June folds until it is opened.
  await page
    .getByRole("region", { name: "épreuves" })
    .getByText(/27 juin/)
    .click();
  await expect(
    page.getByRole("region", { name: "épreuves" }).getByRole("link", { name: /200\sm femmes/ }),
  ).toContainText("Pas de prono : ajoute la finale");

  // The heat was a mistake: the admin makes it a final at another time, then deletes it (#293).
  await page
    .getByRole("region", { name: "épreuves" })
    .getByRole("link", { name: /200\sm femmes/ })
    .click();
  await page.getByRole("button", { name: "Réglages de l'épreuve" }).click();
  // In the sheet: the page of a heat also has its « Tour suivant » (#3048).
  await page
    .getByRole("dialog", { name: "Réglages de l'épreuve" })
    .getByLabel("Tour")
    .selectOption("final");
  await page.getByLabel("Horaire (heure de Paris)").fill("2099-06-27T19:10");
  await page.getByRole("button", { name: "Enregistrer l'épreuve" }).click();
  await expect(page.locator('main:not([aria-busy="true"])').getByRole("status")).toContainText(
    "Enregistré",
  );
  await expect(page.getByLabel("Tour")).toHaveValue("final");
  await expect(page.getByLabel("Horaire (heure de Paris)")).toHaveValue("2099-06-27T19:10");
  await page.getByRole("button", { name: "Réglages de l'épreuve" }).click();
  await page.getByRole("button", { name: "Supprimer l'épreuve" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/competitions/${slug}\\?enregistre=1$`));
  await expect(page.getByRole("region", { name: "épreuves" })).not.toContainText("200 m");

  // The competition's name is corrected.
  await page.getByRole("link", { name: "Modifier", exact: true }).click();
  await page.getByLabel("Nom", { exact: true }).fill(`${name} bis`);
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${name} bis`);

  // Two entered athletes.
  await page.getByRole("tab", { name: /Engagés/ }).click();
  for (const athlete of ["Sha'Carri Richardson", "Julien Alfred"]) {
    await page.getByRole("searchbox", { name: "Rechercher un athlète" }).fill(athlete);
    await page
      .getByRole("search")
      .filter({ has: page.getByRole("searchbox", { name: "Rechercher un athlète" }) })
      .getByRole("button", { name: "Filtrer" })
      .click();
    await page
      .getByRole("list", { name: "Athlètes trouvés" })
      .getByRole("button", { name: "Engager" })
      .first()
      .click();
    await expect(page.getByRole("list", { name: "Athlètes engagés" })).toContainText(athlete);
  }

  // The start list of the event finds any athlete of the sex, entered or not (#1812).
  await page
    .getByRole("tablist", { name: "Contenu de la compétition" })
    .getByRole("tab", { name: "Programme" })
    .click();
  await page
    .getByRole("region", { name: "épreuves" })
    .getByRole("link", { name: /100\sm femmes/ })
    .click();
  await page.getByRole("link", { name: "Modifier la liste" }).click();
  const matches = page.getByRole("list", { name: "Athlètes trouvés" }).getByRole("button");
  await page.getByRole("searchbox", { name: "Rechercher un athlète" }).fill("Richardson");
  await expect(matches.filter({ hasText: "Richardson" })).toHaveCount(1);

  // « Dupliquer » (#1306): the copy is a draft with the entered athletes, and lives on its own.
  await page.goto(`/admin/competitions/${slug}?onglet=reglages`);
  // The competition was renamed « … bis » above: the copy is named « … bis (copie) ».
  const copySlug = `${slug.replace(/-2099$/, "")}-bis-copie-2099`;
  await page.getByRole("button", { name: "Dupliquer", exact: true }).click();
  // The copy takes its events and entered athletes before the redirect: on a loaded CI runner
  // this server action can take longer than the default 5 s (PR #1790).
  await expect(page).toHaveURL(new RegExp(`/admin/competitions/${copySlug}\\?enregistre=1$`), {
    timeout: 30_000,
  });
  await expect(page.getByText("✎ Brouillon", { exact: false }).first()).toBeVisible();
  // The clean-up deletes cascade on the shared pre-production database: one hung past 20 s (#2003).
  sql(`delete from competitions where slug = '${copySlug}'`, { idempotent: true });
  sql(`delete from competitions where slug = '${slug}'`, { idempotent: true });
});

test("correcting the time of a locked event keeps it locked unless the admin reopens it, never once its result is in", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const competition = `test-relock-${tag}`;
  const event = `${competition}-f-100m`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${competition}', 'Test relock ${tag}', '2099-06-25', '2099-06-25') returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${event}', '100 m', 'F', timestamp '2099-06-25 20:35' at time zone 'Europe/Paris',
      now() - interval '1 hour' from c`);
  const player = newPlayer("relock");
  await page.goto(`/epreuves/${event}`);
  await page.locator("main").getByRole("link", { name: "Se connecter", exact: true }).click();
  await signUp(page, player);
  await page.waitForURL(new RegExp(`/epreuves/${event}$`));
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);
  const saved = page.locator('main:not([aria-busy="true"])').getByRole("status");
  const isLocked = () => sql(`select lock_at <= now() from events where slug = '${event}'`);

  // The time moves, the lock stays where it was (#1207).
  await page.goto(`/admin/${event}`);
  await page.getByRole("button", { name: "Réglages de l'épreuve" }).click();
  await expect(page.getByText(/^Verrouillée depuis le /)).toBeVisible();
  await expect(page.getByLabel("Verrouillage")).toBeHidden();
  // From the lock, the settings are blocked: « Corriger une erreur » and a reason open them (#1302).
  await expect(page.getByLabel("Horaire (heure de Paris)")).toBeDisabled();
  await page.getByLabel("Corriger une erreur").check();
  await page.getByLabel("Horaire (heure de Paris)").fill("2099-06-25T20:45");
  await page.getByLabel("Motif").fill("Horaire décalé par l'organisateur");
  await page.getByRole("button", { name: "Enregistrer l'épreuve" }).click();
  await expect(saved).toContainText("Enregistré", { timeout: 60_000 });
  expect(isLocked()).toBe("t");

  // Reopening is a choice. Back to the page without « Enregistré », so the next one is the new save.
  await page.goto(`/admin/${event}`);
  await page.getByRole("button", { name: "Réglages de l'épreuve" }).click();
  await page.getByLabel("Corriger une erreur").check();
  await page.getByLabel("Rouvrir les pronos").check();
  await page.getByLabel("Verrouillage").selectOption("15");
  await page.getByLabel("Motif").fill("Verrou posé trop tôt");
  await page.getByRole("button", { name: "Enregistrer l'épreuve" }).click();
  // Reopening is the longest save (lock, history, revalidation): on the shared pre-production
  // database the button was still « Enregistrement… » after 20 s (#1649).
  await expect(saved).toContainText("Enregistré", { timeout: 60_000 });
  expect(isLocked()).toBe("f");

  // Once its result is in, the event cannot reopen.
  sql(`update events set lock_at = now() - interval '1 hour' where slug = '${event}'`);
  sql(`insert into entries (event_id, athlete_id)
    select e.id, a.id from events e, (select id from athletes order by id limit 1) a
    where e.slug = '${event}'`);
  sql(`insert into results (event_id, athlete_id, rank)
    select event_id, athlete_id, 1 from entries
    where event_id = (select id from events where slug = '${event}')`);
  await page.goto(`/admin/${event}`);
  await page.getByRole("button", { name: "Réglages de l'épreuve" }).click();
  await expect(page.getByText("Résultat saisi : les pronos ne rouvrent plus.")).toBeVisible();
  await expect(page.getByLabel("Rouvrir les pronos")).toHaveCount(0);

  sql(`delete from competitions where slug = '${competition}'`);
});
