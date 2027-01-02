import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { comingCompetition, deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

// Letters only (a name compares without digits): the athletes this run creates are its own.
const runTag = () =>
  Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join(
    "",
  );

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

  // The stadium's city (never Paris in silence: the competition names none), then the days.
  await expect(page.getByRole("button", { name: "Choisis la ville du stade" })).toBeDisabled();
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

const RELAY_LIST = `Meeting Exemple League
Start lists
4x100m Relay Men
Start Time: 17:41
World
Lane Nat Nation Sport Class NR SB
Ranking
1 ZZZ Atlantis
1 - ALPHA A 2 - BETA B`;

test("an unknown relay country is a point to settle, never a silent team, and can be left out (#2449, #3080)", async ({
  page,
}) => {
  const slug = comingCompetition(`e2e-program-relay-${Date.now() % 1000000}`);
  const admin = newPlayer("programrelay");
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
  await page.getByLabel("Texte des listes de départ").fill(RELAY_LIST);
  await page.getByRole("button", { name: "Lire le texte" }).click();

  await expect(page.getByRole("heading", { name: "Pays inconnu" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Créer le programme" })).toBeDisabled();
  // Every nation of the app can be chosen, Hungary included (#3080); then the admin changes their mind.
  await page.getByLabel("Pays de l'équipe").selectOption({ label: "Hongrie" });
  const chosen = page.getByText("« Atlantis » : Hongrie.");
  await expect(chosen).toBeVisible();
  await chosen.getByRole("button", { name: "Changer" }).click();
  await page.getByRole("button", { name: "Laisser l'équipe de côté" }).click();
  await expect(page.getByRole("heading", { name: "Pays inconnu" })).toHaveCount(0);
  await expect(page.getByText("« Atlantis » laissée de côté.")).toBeVisible();

  // The server takes the answer too: the final is created without the team.
  await page.getByLabel("Heure du PDF").selectOption({ label: "Paris" });
  await page.getByRole("button", { name: "Oui, heure de Paris" }).click();
  await page.getByRole("button", { name: "C'est bon" }).click();
  await page.getByRole("button", { name: "Créer le programme" }).click();
  await expect(page.getByRole("heading", { name: "Programme créé" })).toBeVisible();
  await expect(page.getByText(/1 épreuve créée/)).toBeVisible();
  expect(
    sql(`select count(*) from events e join competitions c on c.id = e.competition_id
    left join entries n on n.event_id = e.id
    where c.slug = '${slug}' and e.discipline like 'Relais%' and n.event_id is null`),
  ).toBe("1");

  deleteCompetition(slug);
});

test("the admin creates the program of a start list, then undoes it all (#2057)", async ({
  page,
}) => {
  const slug = comingCompetition(`e2e-program-new-${Date.now() % 1000000}`);
  const tag = runTag();
  // Every athlete of the list is created: « E2e- » gives them a slug the clean-up knows.
  const newName = `E2e-Quillan Zorvex${tag}`;
  const list = START_LIST.replace(/^(\d+(?:-\d+)? \w+) /gm, `$1${tag.toUpperCase()} E2e-`);
  // A woman with the name of a man of the list (#2945).
  // A surname with words of three capitals, and a country no one knows (#3082).
  const longName = `E2e-Aliska Van Der Merwin${tag}`;
  const lostName = `E2e-Ivaro Nordex${tag}`;
  const fullList = `${list}
5 VAN DER MERWIN${tag.toUpperCase()} E2e-Aliska LUX 1:59.05
6 NORDEX${tag.toUpperCase()} E2e-Ivaro QQQ 1:59.10
800m Women
Start Time: 19:30
1 ZORVEX${tag.toUpperCase()} E2e-Quillan FRA`;
  const admin = newPlayer("programnew");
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
  await page.getByLabel("Texte des listes de départ").fill(fullList);
  await page.getByRole("button", { name: "Lire le texte" }).click();

  // The unknown country is a point to settle.
  const create = page.getByRole("button", { name: "Créer le programme" });
  await expect(page.getByRole("heading", { name: "Pays inconnu" })).toBeVisible();

  // Every time zone, searched by city.
  await page.getByLabel("Chercher la ville du stade").fill("Lisb");
  await page.getByLabel("Heure du PDF").selectOption({ label: "Lisbonne" });
  await page.getByRole("button", { name: "Oui, heure de Lisbonne" }).click();
  await page.getByRole("button", { name: "C'est bon" }).click();
  await expect(create).toBeDisabled();
  await page.getByLabel("Pays de l'athlète").selectOption({ label: "Vanuatu" });
  await expect(page.getByText(`« ${lostName} » : Vanuatu.`)).toBeVisible();
  await create.click();

  await expect(page.getByRole("heading", { name: "Programme créé" })).toBeVisible();
  await expect(page.getByText(/3 épreuves créées/)).toBeVisible();
  const events = () =>
    sql(`select count(*) from events e join competitions c on c.id = e.competition_id
    where c.slug = '${slug}'`);
  expect(events()).toBe("4");
  expect(
    sql(`select string_agg(e.gender || a.gender, ',' order by e.gender) from athletes a
      join entries n on n.athlete_id = a.id join events e on e.id = n.event_id
      where a.name = '${newName}'`),
  ).toBe("FF,MM");
  // « First Last », with the PB and SB of the PDF on their file (#2921).
  expect(
    sql(`select string_agg(r.kind || ' ' || r.mark, ', ' order by r.kind) from athlete_records r
      join athletes a on a.id = r.athlete_id where a.name = '${newName}' and r.discipline = '100 m'`),
  ).toBe("pr 10.47, sb 10.72");
  const countryOf = (name: string) =>
    sql(`select country_code from athletes where name = '${name}'`);
  expect(countryOf(longName)).toBe("LUX");
  expect(countryOf(lostName)).toBe("VAN");

  await page.getByRole("button", { name: "Tout annuler" }).click();
  await expect(page.getByRole("heading", { name: "Programme créé" })).toBeHidden();
  expect(events()).toBe("1");
  expect(sql(`select count(*) from athletes where name = '${newName}'`)).toBe("0");

  deleteCompetition(slug);
});

const WHEELCHAIR_LIST = `Meeting Exemple League
Start lists
800m Men
Start Time: 18:45
1 E2E WOLVRIC Brunel FRA
1500m Wheelchair Men
Start Time: 18:55
1 E2E ROLVANE Tibor SUI
2 E2E QUARDIN Silvan FRA
1500m Men
Start Time: 19:10
1 E2E MARNOX Eloi FRA
1500m B Men
Start Time: 20:20
1 E2E DRAVEN Oskar BEL`;

test("a wheelchair race is never the 1500 m, and a repeated final is a choice (#2918)", async ({
  page,
}) => {
  const slug = comingCompetition(`e2e-program-para-${Date.now() % 1000000}`);
  const tag = runTag();
  const list = WHEELCHAIR_LIST.replace(/E2E (\w+) /g, `$1${tag.toUpperCase()} E2e-`);
  const admin = newPlayer("programpara");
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
  await page.getByLabel("Texte des listes de départ").fill(list);
  await page.getByRole("button", { name: "Lire le texte" }).click();
  await page.getByLabel("Heure du PDF").selectOption({ label: "Paris" });
  await page.getByRole("button", { name: "Oui, heure de Paris" }).click();
  await page.getByRole("button", { name: "C'est bon" }).click();

  const create = page.getByRole("button", { name: "Créer le programme" });
  await expect(page.getByRole("heading", { name: "Discipline inconnue" })).toBeVisible();
  await expect(page.getByText(/1500m Wheelchair.*absente du catalogue/)).toBeVisible();
  await page
    .getByRole("region", { name: "À régler" })
    .getByRole("button", { name: "Ignorer l'épreuve" })
    .click();

  await expect(page.getByRole("heading", { name: "Même épreuve plusieurs fois" })).toBeVisible();
  await expect(create).toBeDisabled();
  await page.getByRole("button", { name: "Garder « 1500m », 19:10, 1 engagé" }).click();
  await expect(page.getByText(/« 1500m », 19:10, gardée/)).toBeVisible();
  await create.click();

  await expect(page.getByRole("heading", { name: "Programme créé" })).toBeVisible();
  await expect(page.getByText(/2 épreuves créées, 2 engagés ajoutés/)).toBeVisible();
  const created = (name: string) =>
    sql(`select count(*) from athletes where name ilike 'E2e-% ${name}${tag}'`);
  expect(created("MARNOX")).toBe("1");
  expect(created("ROLVANE")).toBe("0");
  expect(created("DRAVEN")).toBe("0");

  await page.getByRole("button", { name: "Tout annuler" }).click();
  await expect(page.getByRole("heading", { name: "Programme créé" })).toBeHidden();
  expect(created("MARNOX")).toBe("0");
  deleteCompetition(slug);
});

test("the admin is told of a PDF of another day and city, and picks its evening (#3056, #2984)", async ({
  page,
}) => {
  const slug = comingCompetition(`e2e-program-day-${Date.now() % 1000000}`);
  // Four days in Tokyo; the relay of the last evening exists already, at 19:20 there.
  sql(`update competitions set ends_on = starts_on + 3, city = 'Tokyo' where slug = '${slug}'`);
  sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, slug || '-relay', 'Relais 4x100 m', 'F',
      (ends_on + time '19:20') at time zone 'Asia/Tokyo',
      (ends_on + time '19:15') at time zone 'Asia/Tokyo'
    from competitions where slug = '${slug}'`);
  const list = `Meeting Exemple League
Phare Stadium - London (GBR)
30 December 2026
4x100m Relay Women
Start Time: 19:20
1 FRA France
2 BEL Belgium`;
  const admin = newPlayer("programday");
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
  await page.getByLabel("Texte des listes de départ").fill(list);
  await page.getByRole("button", { name: "Lire le texte" }).click();

  // Another day, another city: a point to settle.
  await expect(page.getByRole("heading", { name: "Est-ce le bon PDF ?" })).toBeVisible();
  await expect(page.getByText(/Le PDF est daté du 30 décembre 2026/)).toBeVisible();
  await expect(page.getByText("Le PDF dit London, la compétition dit Tokyo.")).toBeVisible();
  const submit = page.getByRole("button", { name: "Mettre à jour le programme" });
  await expect(submit).toBeDisabled();
  await page.getByRole("button", { name: "Oui, c'est le bon" }).click();
  await page.getByRole("button", { name: "Oui, heure de Tokyo" }).click();

  // On the first day, the relay would change day, not time: both days are written.
  await expect(page.getByRole("heading", { name: /change de jour/ })).toBeVisible();
  const evening = page.getByLabel(/^1 épreuve : /);
  await expect(evening.locator("option")).toHaveCount(4);
  await evening.selectOption({ index: 3 });
  await expect(page.getByRole("heading", { name: /change de jour/ })).toHaveCount(0);
  await page.getByRole("button", { name: "C'est bon" }).click();
  await expect(submit).toBeEnabled();

  deleteCompetition(slug);
});

test("a new version names the finals it would add back, and the admin leaves one out (#2983)", async ({
  page,
}) => {
  const slug = comingCompetition(`e2e-program-again-${Date.now() % 1000000}`);
  const tag = runTag().toUpperCase();
  // One athlete runs both finals: created once, counted once (#2995).
  const list = `Meeting Exemple League
Start lists
800m Men
Start Time: 18:45
1 WOLVRIC${tag} E2e-Brunel FRA
1500m Men
Start Time: 19:10
1 WOLVRIC${tag} E2e-Brunel FRA
2 MARNOX${tag} E2e-Eloi FRA`;
  const admin = newPlayer("programagain");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
  );
  await passSecondFactor(page);

  const giveList = async () => {
    await page.goto(`/admin/competitions/${slug}`);
    await page.getByText("Donner le PDF des listes de départ").click();
    await page.getByRole("button", { name: "Coller le texte des listes" }).click();
    await page.getByLabel("Texte des listes de départ").fill(list);
    await page.getByRole("button", { name: "Lire le texte" }).click();
    await page.getByLabel("Heure du PDF").selectOption({ label: "Paris" });
    await page.getByRole("button", { name: "Oui, heure de Paris" }).click();
    await page.getByRole("button", { name: "C'est bon" }).click();
  };

  await giveList();
  await expect(page.getByText("2 athlètes à créer", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Créer le programme" }).click();
  await expect(
    page.getByText(/2 épreuves créées, 3 engagés ajoutés, 2 athlètes créés/),
  ).toBeVisible();

  const finals = () =>
    sql(`select count(*) from events e join competitions c on c.id = e.competition_id
    where c.slug = '${slug}' and e.discipline = '1500 m'`);
  sql(`delete from events e using competitions c
    where c.id = e.competition_id and c.slug = '${slug}' and e.discipline = '1500 m'`);
  expect(finals()).toBe("0");

  await giveList();
  const update = page.getByRole("region", { name: "Nouvelle version" });
  await expect(update.getByText("finale nouvelle", { exact: true })).toBeVisible();
  await update.getByRole("button", { name: /^Ne pas créer 1500 m/ }).click();
  await expect(update.getByRole("button", { name: /^1500 m.*ne sera pas créée/ })).toBeVisible();
  await page.getByRole("button", { name: "Mettre à jour le programme" }).click();
  await expect(page.getByText(/0 épreuve créée, 1 mise à jour/)).toBeVisible();
  expect(finals()).toBe("0");

  deleteCompetition(slug);
});

const YOUTH_LIST = `Meeting Exemple League
Start lists
800m Men
Start Time: 17:30
1 WOLVRIC Brunel FRA
4x100m Relay U18 Mixed
Start Time: 17:41
Lane Nat Nation Sport Class NR SB
2 FRA France U18
3 GBR Great Britain U18
1500m Men
Start Time: 19:10
1 MARNOX Eloi FRA`;

test("a youth relay is a point to settle, and any event can be left out (#2982)", async ({
  page,
}) => {
  const slug = comingCompetition(`e2e-program-youth-${Date.now() % 1000000}`);
  const admin = newPlayer("programyouth");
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
  await page.getByLabel("Texte des listes de départ").fill(YOUTH_LIST);
  await page.getByRole("button", { name: "Lire le texte" }).click();

  const settle = page.getByRole("region", { name: "À régler" });
  await expect(settle.getByText(/4x100m Relay U18.*absente du catalogue/)).toBeVisible();
  await settle.getByRole("button", { name: "Ignorer l'épreuve" }).click();
  await expect(settle.getByText(/4x100m Relay U18.*épreuve ignorée/)).toBeVisible();

  // A known event is left out from the list, then taken back.
  const program = page.getByRole("region", { name: "Le programme" });
  const race = program.getByRole("listitem").filter({ hasText: /1500\sm/ });
  await race.getByText(/1500\sm/).click();
  await race.getByRole("button", { name: "Ignorer l'épreuve" }).click();
  await expect(race).toHaveCount(0);
  const ignored = program.getByText(/1500\sm.*épreuve ignorée/);
  await expect(ignored).toBeVisible();
  await program.getByRole("button", { name: "Reprendre" }).click();
  await expect(ignored).toHaveCount(0);
  await expect(race).toHaveCount(1);

  deleteCompetition(slug);
});

const MARKS_LIST = (surname: string) => `Meeting Exemple League
Start lists
4x100m Relay Mixed Club Connect
Start Time: 15:00
1 FRA France
100m Men
Start Time: 15:30
Lane Name Nat Date of Birth Sport Class PB SB
1 ${surname} E2e-Connu FRA 2004 10.47 10.72 929`;

test("the marks of a known athlete change only once the admin said yes (#2921)", async ({
  page,
}) => {
  const tag = runTag();
  const slug = comingCompetition(`e2e-program-marks-${Date.now() % 1000000}`);
  const athlete = `e2e-connu-zorvex${tag}`;
  sql(`with a as (insert into athletes (slug, name, country_code, gender)
        values ('${athlete}', 'E2e-Connu Zorvex${tag}', 'FRA', 'M') returning id)
      insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, source)
      select id, '100 m', 'sb', '10.95', 10.95, 'admin' from a`);
  const marks = () =>
    sql(`select string_agg(r.kind || ' ' || r.mark, ', ' order by r.kind) from athlete_records r
      join athletes a on a.id = r.athlete_id where a.slug = '${athlete}'`);
  const admin = newPlayer("programmarks");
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
  await page
    .getByLabel("Texte des listes de départ")
    .fill(MARKS_LIST(`ZORVEX${tag.toUpperCase()}`));
  await page.getByRole("button", { name: "Lire le texte" }).click();
  await page.getByLabel("Heure du PDF").selectOption({ label: "Paris" });
  await page.getByRole("button", { name: "Oui, heure de Paris" }).click();
  await page.getByRole("button", { name: "C'est bon" }).click();

  // An event the app does not read is named, never left out in silence.
  await expect(page.getByText(/1 épreuve du PDF laissée de côté.*Club Connect/)).toBeVisible();
  const create = page.getByRole("button", { name: "Créer le programme" });
  await expect(create).toBeDisabled();
  await expect(page.getByText(/SB 10\.95 → 10\.72/)).toBeVisible();
  await expect(page.getByText(/PB 10\.47 \(aucun sur la fiche\)/)).toBeVisible();
  await page.getByRole("button", { name: "Mettre à jour", exact: true }).click();
  await create.click();
  await expect(page.getByRole("heading", { name: "Programme créé" })).toBeVisible();
  expect(marks()).toBe("pr 10.47, sb 10.72");

  await page.getByRole("button", { name: "Tout annuler" }).click();
  await expect(page.getByRole("heading", { name: "Programme créé" })).toBeHidden();
  expect(marks()).toBe("sb 10.95");

  deleteCompetition(slug);
  sql(`delete from athletes where slug = '${athlete}'`);
});

test("an athlete known by a usual first name is a question, then recognised (#2924)", async ({
  page,
}) => {
  const tag = runTag();
  const slug = comingCompetition(`e2e-program-name-${Date.now() % 1000000}`);
  const athlete = `e2e-momo-zorvex${tag}`;
  const usual = `E2e-Momo Zorvex${tag}`;
  const official = `E2e-Armandus Zorvex${tag}`;
  sql(`insert into athletes (slug, name, country_code, gender)
    values ('${athlete}', '${usual}', 'FRA', 'M')`);
  const admin = newPlayer("programname");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
  );
  await passSecondFactor(page);
  const read = async () => {
    await page.goto(`/admin/competitions/${slug}`);
    await page.getByText("Donner le PDF des listes de départ").click();
    await page.getByRole("button", { name: "Coller le texte des listes" }).click();
    await page
      .getByLabel("Texte des listes de départ")
      .fill(
        `Meeting Exemple League\n100m Men\nStart Time: 15:30\n1 ZORVEX${tag.toUpperCase()} E2e-Armandus FRA 2004`,
      );
    await page.getByRole("button", { name: "Lire le texte" }).click();
    await page.getByLabel("Heure du PDF").selectOption({ label: "Paris" });
    await page.getByRole("button", { name: "Oui, heure de Paris" }).click();
    await page.getByRole("button", { name: "C'est bon" }).click();
  };
  const question = page.getByRole("heading", { name: "Nom presque reconnu" });
  const create = page.getByRole("button", { name: "Créer le programme" });

  await read();
  await expect(question).toBeVisible();
  await expect(create).toBeDisabled();
  await page.getByRole("button", { name: `Oui, ${usual} (FRA)` }).click();
  await expect(page.getByText(`« ${official} » relié à ${usual}.`)).toBeVisible();
  await create.click();
  await expect(page.getByRole("heading", { name: "Programme créé" })).toBeVisible();
  expect(sql(`select count(*) from athletes where name ilike '%zorvex${tag}'`)).toBe("1");

  await read();
  await expect(page.getByText(/Tout est réglé/)).toBeVisible();
  await expect(question).toHaveCount(0);

  deleteCompetition(slug);
  sql(`delete from athletes where slug = '${athlete}'`);
});

test("the preview says when a program creates too many athletes, before the admin confirms (#3081)", async ({
  page,
}) => {
  const slug = comingCompetition(`e2e-program-big-${Date.now() % 1000000}`);
  const admin = newPlayer("programbig");
  await page.goto("/profil");
  await signUp(page, admin);
  await page.waitForURL(/\/profil$/);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
  );
  await passSecondFactor(page);

  // 1,001 invented names, all different, in the first event: nothing is created by this test.
  const letter = (n: number) => String.fromCharCode(97 + (n % 26));
  const crowd = Array.from(
    { length: 1001 },
    (_, i) => `${i + 1} QORVEX Z${letter(i / 676)}${letter(i / 26)}${letter(i)} FRA 2004`,
  );
  await page.goto(`/admin/competitions/${slug}`);
  await page.getByText("Donner le PDF des listes de départ").click();
  await page.getByRole("button", { name: "Coller le texte des listes" }).click();
  await page
    .getByLabel("Texte des listes de départ")
    .fill(
      [
        "Meeting Exemple League",
        "100m Men",
        "Start Time: 15:30",
        ...crowd,
        "800m Men",
        "Start Time: 18:45",
        "1 WOLVRIC Brunel FRA 2004",
      ].join("\n"),
    );
  await page.getByRole("button", { name: "Lire le texte" }).click();
  await page.getByLabel("Heure du PDF").selectOption({ label: "Paris" });
  await page.getByRole("button", { name: "Oui, heure de Paris" }).click();
  await page.getByRole("button", { name: "C'est bon" }).click();

  const tooMany = page.getByRole("heading", { name: "Trop d'athlètes nouveaux" });
  const bigFinal = page.getByRole("heading", { name: "Trop d'engagés dans une épreuve" });
  const create = page.getByRole("button", { name: "Créer le programme" });
  await expect(tooMany).toBeVisible();
  await expect(page.getByText(/au plus par import, ce PDF en crée 1\s002/)).toBeVisible();
  await expect(bigFinal).toBeVisible();
  await expect(page.getByText(/1\s001 engagés, 200 au plus par épreuve/)).toBeVisible();
  await expect(create).toBeDisabled();

  // The event left aside, the rest can be created.
  const event = page
    .getByRole("listitem")
    .filter({ has: page.locator("summary", { hasText: "15:30" }) });
  await event.locator("summary").click();
  await event.getByRole("button", { name: "Ignorer l'épreuve" }).click();
  await expect(tooMany).toHaveCount(0);
  await expect(bigFinal).toHaveCount(0);
  await expect(create).toBeEnabled();

  deleteCompetition(slug);
});
