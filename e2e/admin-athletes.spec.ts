import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { openAdminSection, passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("an admin creates an athlete, adds a discipline with a PB and an SB, shown on the public page", async ({
  page,
}) => {
  // A failed run leaves its athlete behind (pre-production is never reset, #819).
  sql(`delete from athletes where slug like 'inventee-e2e-%'`);
  const tag = `${Date.now() % 1000000}`;
  const name = `Inventée E2E ${tag}`;
  const slug = `inventee-e2e-${tag}`;
  const player = newPlayer("athletes");
  await page.goto("/epreuves/f-100m");
  await page
    .locator('main:not([aria-busy="true"])')
    .getByRole("link", { name: "Se connecter", exact: true })
    .click();
  await signUp(page, player);
  await page.waitForURL(/\/epreuves\/f-100m$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);

  await page.goto("/admin");
  await openAdminSection(page, "Athlètes");
  // The admin creates the athlete with her main discipline.
  await page.getByRole("button", { name: "Ajouter des athlètes" }).click();
  await page.getByRole("link", { name: "Créer un athlète" }).click();
  await page.getByLabel("Nom").fill(name);
  await page.getByLabel("Pays", { exact: true }).fill("fra");
  await page.getByLabel("Catégorie").selectOption("F");
  await page.getByLabel("Discipline principale").selectOption("100 m");
  await page.getByRole("button", { name: "Créer l'athlète" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/athletes/${slug}\\?enregistre=1$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);

  // She shows among the 100 m women of France, not among the men (#300). Searched by her tag:
  // in pre-production, the athletes of earlier runs push her off the list's first page (#830).
  await page.goto("/admin/athletes");
  await page.getByRole("searchbox", { name: "Rechercher un athlète" }).fill(tag);
  await page.getByLabel("Par discipline").selectOption("100 m");
  await page.getByLabel("Par sexe").selectOption("M");
  await page.getByRole("button", { name: "Filtrer" }).click();
  await expect(page.getByText(/^\d+ athlètes?$/)).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(0);
  await page.getByLabel("Par sexe").selectOption("F");
  await page.getByLabel("Par pays").selectOption("FRA");
  await page.getByRole("button", { name: "Filtrer" }).click();
  await expect(page).toHaveURL(/discipline=100\+m&sexe=F&pays=FRA/);
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();

  await page.getByRole("link", { name: new RegExp(name) }).click();

  await page.getByLabel("Ajouter une discipline").selectOption("200 m");
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(page.locator('main:not([aria-busy="true"])').getByRole("status")).toHaveText(
    "Enregistré.",
  );

  // A mark that is not a time is refused with a clear message.
  await page.getByLabel("PB au 200 m").fill("2m10");
  await page.getByRole("button", { name: "Enregistrer PB et SB du 200 m" }).click();
  await expect(page.locator('main:not([aria-busy="true"])').getByRole("alert")).toContainText(
    "ne correspond pas à la discipline",
  );

  await page.getByLabel("PB au 200 m").fill("22.10");
  await page.getByLabel("SB au 200 m").fill("22.45");
  await page.getByRole("button", { name: "Enregistrer PB et SB du 200 m" }).click();
  await expect(page.locator('main:not([aria-busy="true"])').getByRole("status")).toHaveText(
    "Enregistré.",
  );

  // Back to a player to look at the public pages as they see them.
  sql(
    `update profiles set is_admin = false where id = (select id from auth.users where email = '${player.email}')`,
  );
  await page.goto(`/athletes/${slug}`);
  // The loading skeleton (`aria-busy`) can still sit next to the streamed page for a moment (#871).
  const records = page.locator('main:not([aria-busy="true"])');
  await expect(records).toContainText("200 m");
  await expect(records).toContainText("22.10");
  await expect(records).toContainText("22.45");

  sql(`delete from athletes where slug = '${slug}'`);
});

test("an admin links an athlete to link to Wikidata, undoes it, and one marked absent leaves the list", async ({
  page,
}) => {
  // A failed run leaves its athletes behind (pre-production is never reset, #819).
  sql(`delete from athletes where slug like 'wikidata-e2e-%'`);
  // Pre-production holds real athletes to review, and the list shows 20 by id: park them out of
  // the list while the test runs, then put them back.
  const parked = sql(
    `select string_agg(id::text, ',') from athletes where wikidata_status = 'to_review'`,
  ).trim();
  const park = (ids: string, status: string) =>
    ids
      ? sql(
          `update athletes set wikidata_status = '${status}' where id in ('${ids.split(",").join("','")}')`,
        )
      : "";
  park(parked, "unknown");
  try {
    const tag = `${Date.now() % 1000000}`;
    const item = `Q${900000000 + (Date.now() % 90000000)}`;
    const linked = { name: `Reliée E2E ${tag}`, slug: `wikidata-e2e-a-${tag}` };
    const absent = { name: `Absente E2E ${tag}`, slug: `wikidata-e2e-b-${tag}` };
    for (const a of [linked, absent]) {
      sql(`insert into athletes (slug, name, country_code, gender, wikidata_status)
      values ('${a.slug}', '${a.name}', 'FRA', 'F', 'to_review')`);
      sql(`insert into athlete_wikidata_candidates (athlete_id, wikidata_id, label, description, birth_date, country_code)
      select id, '${a.slug === linked.slug ? item : "Q" + (800000000 + (Date.now() % 90000000))}', '${a.name}',
             'athlète française', date '1995-03-02', 'FRA'
      from athletes where slug = '${a.slug}'`);
    }
    const player = newPlayer("wikidata");
    await page.goto("/epreuves/f-100m");
    await page
      .locator('main:not([aria-busy="true"])')
      .getByRole("link", { name: "Se connecter", exact: true })
      .click();
    await signUp(page, player);
    await page.waitForURL(/\/epreuves\/f-100m$/);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    await passSecondFactor(page);

    await page.goto("/admin/athletes");
    // « À relier à World Athletics » is another region (#1392).
    const toLink = page.getByRole("region", { name: /^À relier \d/ });
    await expect(toLink.getByRole("article", { name: linked.name })).toContainText(
      "Né(e) le 02/03/1995",
    );
    await expect(
      toLink.getByRole("link", { name: /Voir .* sur Wikidata \(nouvel onglet\)/ }).first(),
    ).toHaveAttribute("target", "_blank");

    // One is linked to her item…
    await toLink.getByRole("button", { name: new RegExp(`C'est lui.*${linked.name}`) }).click();
    await expect(page.locator('main:not([aria-busy="true"])').getByRole("status")).toHaveText(
      "Enregistré.",
    );
    await expect(toLink.getByRole("article", { name: linked.name })).toHaveCount(0);
    await page.goto(`/admin/athletes/${linked.slug}`);
    await expect(page.getByRole("link", { name: new RegExp(item) })).toHaveAttribute(
      "href",
      `https://www.wikidata.org/wiki/${item}`,
    );

    // …then the link is undone.
    await page.getByRole("button", { name: "Défaire le lien" }).click();
    await expect(page.getByText("Pas encore cherché")).toBeVisible();
    await expect(page.getByRole("button", { name: "Défaire le lien" })).toHaveCount(0);

    // The other is marked absent and leaves the list.
    await page.goto("/admin/athletes");
    await toLink
      .getByRole("button", { name: new RegExp(`Pas dans Wikidata : ${absent.name}`) })
      .click();
    await expect(toLink.getByRole("article", { name: absent.name })).toHaveCount(0);
    await page.goto(`/admin/athletes/${absent.slug}`);
    await expect(page.getByText("Pas dans Wikidata")).toBeVisible();
    sql(`delete from athletes where slug like 'wikidata-e2e-%'`);
  } finally {
    park(parked, "to_review");
  }
});

test("an admin links an athlete to World Athletics, undoes it, pastes the address of the page, and one with no page leaves the list (#1392)", async ({
  page,
}) => {
  sql(`delete from athletes where slug like 'wa-e2e-%'`);
  // Athletes already to review would push these out of the list (20 shown): parked meanwhile.
  const parked = sql(
    `select string_agg(id::text, ',') from athletes where world_athletics_status = 'to_review'`,
  ).trim();
  const park = (ids: string, status: string) =>
    ids
      ? sql(
          `update athletes set world_athletics_status = '${status}' where id in ('${ids.split(",").join("','")}')`,
        )
      : "";
  park(parked, "unknown");
  try {
    const tag = `${Date.now() % 1000000}`;
    const pageId = String(900000000000 + (Date.now() % 90000000000));
    const otherId = String(800000000000 + (Date.now() % 90000000000));
    const linked = { name: `Reliée WA E2E ${tag}`, slug: `wa-e2e-a-${tag}`, id: pageId };
    const absent = { name: `Sans fiche WA E2E ${tag}`, slug: `wa-e2e-b-${tag}`, id: otherId };
    for (const a of [linked, absent]) {
      sql(`insert into athletes (slug, name, country_code, gender, world_athletics_status)
      values ('${a.slug}', '${a.name}', 'FRA', 'F', 'to_review')`);
      sql(`insert into athlete_world_athletics_candidates (athlete_id, world_athletics_id, name, country_code)
      select id, '${a.id}', '${a.name}', 'BEL' from athletes where slug = '${a.slug}'`);
    }
    const player = newPlayer("worldathletics");
    await page.goto("/epreuves/f-100m");
    await page
      .locator('main:not([aria-busy="true"])')
      .getByRole("link", { name: "Se connecter", exact: true })
      .click();
    await signUp(page, player);
    await page.waitForURL(/\/epreuves\/f-100m$/);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    await passSecondFactor(page);

    await page.goto("/admin/athletes");
    const toLink = page.getByRole("region", { name: /^À relier à World Athletics/ });
    await expect(toLink.getByRole("article", { name: linked.name })).toContainText("BEL");
    await expect(
      toLink.getByRole("link", {
        name: `Voir la fiche World Athletics de ${linked.name} (nouvel onglet)`,
      }),
    ).toHaveAttribute("target", "_blank");

    // One is linked to the page proposed…
    await toLink
      .getByRole("button", { name: `Relier ${linked.name} à la fiche ${linked.id}` })
      .click();
    await expect(page.locator('main:not([aria-busy="true"])').getByRole("status")).toHaveText(
      "Enregistré.",
    );
    await expect(toLink.getByRole("article", { name: linked.name })).toHaveCount(0);
    await page.goto(`/admin/athletes/${linked.slug}`);
    const box = page.getByRole("region", { name: "World Athletics", exact: true });
    await expect(box.getByRole("link", { name: /Voir la fiche World Athletics/ })).toHaveAttribute(
      "href",
      `https://www.worldathletics.org/en/athletes/_-${linked.id}/bests`,
    );

    // …the link is undone…
    await box.getByRole("button", { name: "Défaire le lien" }).click();
    await expect(box.getByText("Pas encore lue")).toBeVisible();

    // …and set again from the address of the page, pasted.
    await box
      .getByLabel("Adresse de la fiche ou numéro")
      .fill(`https://worldathletics.org/athletes/france/reliee-wa-e2e-${linked.id}`);
    await box.getByRole("button", { name: "Relier", exact: true }).click();
    await expect(box.getByText("Fiche reliée")).toBeVisible();

    // The other has no page: she leaves the list.
    await page.goto("/admin/athletes");
    await toLink
      .getByRole("button", {
        name: `Aucune fiche World Athletics ne correspond à ${absent.name}`,
      })
      .click();
    await expect(toLink.getByRole("article", { name: absent.name })).toHaveCount(0);
    await page.goto(`/admin/athletes/${absent.slug}`);
    await expect(
      page
        .getByRole("region", { name: "World Athletics", exact: true })
        .getByText("Pas de fiche World Athletics"),
    ).toBeVisible();
    sql(`delete from athletes where slug like 'wa-e2e-%'`);
  } finally {
    park(parked, "to_review");
  }
});

test("an admin pastes athletes, merges a duplicate into the athlete kept and deletes one never used", async ({
  page,
}) => {
  // Pre-production is shared and never reset (#819): the test only touches the athletes carrying
  // its own tag, so another run cannot delete them under it, and it cannot delete another run's.
  const tag = `${Date.now() % 1000000}${Math.floor(Math.random() * 1000)}`;
  const kept = { name: `Collée Gardée ${tag}`, slug: `collee-gardee-${tag}` };
  sql(`insert into athletes (slug, name, country_code, gender)
    values ('${kept.slug}', '${kept.name}', 'FRA', 'F')`);
  const player = newPlayer("paste");
  await page.goto("/epreuves/f-100m");
  await page
    .locator('main:not([aria-busy="true"])')
    .getByRole("link", { name: "Se connecter", exact: true })
    .click();
  await signUp(page, player);
  await page.waitForURL(/\/epreuves\/f-100m$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);

  // The paste: one athlete already known, two to create.
  await page.goto("/admin/athletes");
  await page.getByRole("button", { name: "Ajouter des athlètes" }).click();
  await page.getByRole("link", { name: "Coller une liste de départ" }).click();
  await page
    .getByLabel("Colle la liste des athlètes")
    .fill(
      [
        "Nom;Pays;Sexe;Discipline;PB",
        `${kept.name};FRA;F;100 m;11.20`,
        `Collée Doublon ${tag};FRA;F;100 m;11.30`,
        `Collée Seule ${tag};FRA;F;100 m;`,
      ].join("\n"),
    );
  await page.getByRole("button", { name: "Analyser" }).click();
  await expect(
    page.getByText("2 à créer, 1 déjà connu, 0 à confirmer, 0 ligne invalide"),
  ).toBeVisible();
  const report = page.getByRole("list", { name: "Aperçu de l'import" });
  await expect(report).toContainText(`Déjà là : ${kept.name}, FRA`);
  await page.getByRole("button", { name: "Créer 2 athlètes" }).click();
  await expect(page.getByText("2 athlètes créés.")).toBeVisible();

  // The duplicate merges into the athlete kept: its PB goes with it.
  await page.goto(`/admin/athletes/collee-doublon-${tag}`);
  await page.getByRole("searchbox", { name: "Nom de l'athlète à garder" }).fill(kept.name);
  await page.getByRole("button", { name: "Chercher" }).click();
  await page.getByRole("link", { name: `Garder ${kept.name}, FRA` }).click();
  await expect(
    page.getByText(`Fusionner Collée Doublon ${tag} · FRA dans ${kept.name} · FRA ?`),
  ).toBeVisible();
  await page.getByRole("button", { name: "Fusionner", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/athletes/${kept.slug}\\?fusionne=1$`));
  await expect(page.locator('main:not([aria-busy="true"])').getByRole("status")).toHaveText(
    "Athlètes fusionnés.",
  );
  await expect(page.getByLabel("PB au 100 m")).toHaveValue("11.30");
  expect(sql(`select count(*) from athletes where slug = 'collee-doublon-${tag}'`).trim()).toBe(
    "0",
  );

  // The athlete never used is deleted.
  await page.goto(`/admin/athletes/collee-seule-${tag}`);
  await page.getByText("Supprimer cette fiche…").click();
  await page.getByRole("button", { name: "Oui, supprimer la fiche" }).click();
  await expect(page).toHaveURL(/\/admin\/athletes\?supprime=1$/);
  await expect(page.getByText("Athlète supprimé.")).toBeVisible();

  sql(`delete from athletes where slug like 'collee-%-${tag}'`);
});

test("an admin settles the gap between a manual PB and Wikidata: takes it, undoes it, keeps it (#1319)", async ({
  page,
}) => {
  // A failed run leaves its athlete behind (pre-production is never reset, #819).
  sql(`delete from athletes where slug like 'ecart-e2e-%'`);
  const tag = `${Date.now() % 1000000}${Math.floor(Math.random() * 1000)}`;
  const athlete = { name: `Écart E2E ${tag}`, slug: `ecart-e2e-${tag}` };
  // A PB typed by the admin, and the different value the weekly script read on Wikidata.
  sql(`insert into athletes (slug, name, country_code, gender)
    values ('${athlete.slug}', '${athlete.name}', 'FRA', 'F')`);
  sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
    select id, '400 m', true from athletes where slug = '${athlete.slug}'`);
  sql(`insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, verified, source)
    select id, '400 m', 'pr', '55.12', 55.12, date '2026-06-04', true, 'admin'
    from athletes where slug = '${athlete.slug}'`);
  sql(`insert into athlete_record_gaps (athlete_id, discipline, kind, source, mark, mark_value, record_date)
    select id, '400 m', 'pr', 'wikidata', '55.40', 55.40, date '2026-07-01'
    from athletes where slug = '${athlete.slug}'`);
  try {
    const player = newPlayer("gaps");
    await page.goto("/epreuves/f-100m");
    await page
      .locator('main:not([aria-busy="true"])')
      .getByRole("link", { name: "Se connecter", exact: true })
      .click();
    await signUp(page, player);
    await page.waitForURL(/\/epreuves\/f-100m$/);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    await passSecondFactor(page);

    // The dashboard lists the gap to settle.
    await page.goto("/admin/tableau-de-bord");
    await expect(
      page
        .getByRole("region", { name: /À faire/ })
        .getByRole("link", { name: /entre une correction et Wikidata à trancher/ }),
    ).toBeVisible();

    await page.goto(`/admin/athletes/${athlete.slug}`);
    const main = page.locator('main:not([aria-busy="true"])');
    await expect(main.getByText("1 écart à trancher sur cette fiche")).toBeVisible();
    await expect(main.getByText(/^Wikidata dit 55\.40 \(lu le /)).toBeVisible();
    await expect(main.getByText("Corrigé à la main, protégé")).toBeVisible();

    // The admin takes the value read…
    await main.getByRole("button", { name: "Prendre 55.40" }).click();
    await expect(main.getByRole("status")).toContainText("Valeur prise de Wikidata.");
    await expect(page.getByLabel("PB au 400 m")).toHaveValue("55.40");

    // …undoes it: the manual PB is back, the gap is open again…
    await main.getByRole("status").getByRole("button", { name: "Annuler" }).click();
    await expect(main.getByRole("status")).toHaveText(
      "Choix annulé : l'écart est de nouveau à trancher.",
    );
    await expect(page.getByLabel("PB au 400 m")).toHaveValue("55.12");

    // …then keeps it: no more alert on the file.
    await main.getByRole("button", { name: "Garder 55.12" }).click();
    await expect(main.getByRole("status")).toContainText("Gardé.");
    await expect(main.getByText("1 écart à trancher sur cette fiche")).toHaveCount(0);
    await expect(page.getByLabel("PB au 400 m")).toHaveValue("55.12");
  } finally {
    sql(`delete from athletes where slug = '${athlete.slug}'`);
  }
});
