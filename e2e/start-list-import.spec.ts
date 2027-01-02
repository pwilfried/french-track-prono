import { expect, mainOf, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, newSignedInPlayer, signUp } from "./players";

test("an admin imports a pasted start list, with fuzzy names and a new athlete", async ({
  page,
}) => {
  const slug = `e2e-import-${Date.now() % 1000000}`;
  sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${slug}', '100 m', 'F', now() + interval '60 days', now() + interval '59 days'
    from competitions where slug = 'ultimate-championship-2026'`);
  const player = newPlayer("import");
  await page.goto(`/epreuves/${slug}`);
  await mainOf(page).getByRole("link", { name: "Se connecter", exact: true }).click();
  await signUp(page, player);
  await page.waitForURL(new RegExp(`/epreuves/${slug}$`));
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);

  await page.goto(`/admin/${slug}/depart`);
  await page.getByRole("link", { name: "Importer une liste (CSV)" }).click();
  const paste = page.getByLabel("Colle la liste de départ");

  // A paste without names is explained, not a crash.
  await paste.fill("10.71,10.75\n10.80,10.82");
  await page.getByRole("button", { name: "Analyser" }).click();
  await expect(mainOf(page).getByRole("alert")).toContainText("Aucune colonne de noms");

  // A name of letters only: the matching ignores digits, so a name told apart by a number alone
  // would match the newcomer of an earlier run, still there in pre-production (#819, #830).
  const letters = Array.from({ length: 8 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join("");
  const newcomer = `Inventée ${letters.charAt(0).toUpperCase()}${letters.slice(1)}`;
  await paste.fill(`RICHARDSON Sha'carri;USA;10.71\nAlfred Julien;LCA\n${newcomer};FRA;11.20`);
  await page.getByRole("button", { name: "Analyser" }).click();
  await expect(mainOf(page).getByRole("status")).toHaveText(
    "2 reconnus · 0 à confirmer · 1 nouveau",
  );

  await page.getByRole("button", { name: "Appliquer (3 athlètes)" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/${slug}/depart\\?enregistre=1$`));
  await expect(mainOf(page).getByRole("status")).toContainText("3 athlètes");

  // Back to a player to look at the public pages as they see them.
  sql(
    `update profiles set is_admin = false where id = (select id from auth.users where email = '${player.email}')`,
  );
  await page.goto(`/epreuves/${slug}`);
  await expect(mainOf(page)).toContainText("Sha'Carri Richardson");
  await expect(mainOf(page)).toContainText(newcomer);

  sql(`delete from events where slug = '${slug}'`);
  sql(`delete from athletes where name = '${newcomer}'`);
});

/** Five names of letters only, new at each run: the matching of the import ignores digits. */
function inventedNames() {
  const letters = Array.from({ length: 6 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join("");
  const names = ["Alba", "Berthe", "Carla", "Dora", "Elsa"].map((n) => `Inventée ${n}${letters}`);
  return { letters, names };
}

/**
 * An open final with odds, its competition and its athletes `<tag>-1` to `<tag>-5`: the first four
 * are on the start list and in the odds, the first three are the saved podium of the player.
 */
function openFinal(tag: string, names: string[], email: string) {
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on, odds_enabled)
      values ('${tag}', 'Test forfait ${tag}', current_date + 5, current_date + 6, true) returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${tag}', '100 m', 'F', now() + interval '5 days', now() + interval '5 days'
      from c returning id
    ), a as (
      insert into athletes (slug, name, country_code, gender)
      select '${tag}-' || n, name, 'FRA', 'F'
      from unnest(array[${names.map((n) => `'${n}'`).join(", ")}]) with ordinality as x(name, n)
      returning id, slug
    ), en as (
      insert into entries (event_id, athlete_id)
      select e.id, a.id from e, a where a.slug <> '${tag}-5'
    )
    insert into event_odds (event_id, athlete_id, odds)
    select e.id, a.id, 3 from e, a where a.slug <> '${tag}-5' union all select e.id, null, 9 from e`);
  sql(`insert into predictions (user_id, event_id, p1, p2, p3)
    select u.id, e.id, a1.id, a2.id, a3.id
    from auth.users u, events e, athletes a1, athletes a2, athletes a3
    where u.email = '${email}' and e.slug = '${tag}' and a1.slug = '${tag}-1'
      and a2.slug = '${tag}-2' and a3.slug = '${tag}-3'`);
}

test("an admin takes a finalist players picked off the start list, once confirmed", async ({
  page,
}) => {
  // Not the loading skeleton, which can still sit next to the streamed page for a moment (#871).
  const main = mainOf(page);
  // Four athletes of its own on the start list and in the odds; the first is on a podium.
  const tag = `e2e-forfait-${Date.now().toString(36)}`;
  const { letters, names } = inventedNames();
  const [gone, second, , fourth, fresh] = names as [string, string, string, string, string];
  const { email } = await newSignedInPlayer(page, "forfait");
  openFinal(tag, names, email);
  sql(`update profiles set is_admin = true
    where id = (select id from auth.users where email = '${email}')`);
  await passSecondFactor(page);

  // The real finalists: the first is not one of them, a fifth is.
  await page.goto(`/admin/${tag}/import`);
  await page.getByLabel("Colle la liste de départ").fill(names.slice(1).join("\n"));
  await page.getByRole("button", { name: "Analyser" }).click();
  await page.getByRole("button", { name: "Appliquer (4 athlètes)" }).click();
  const sheet = page.getByRole("dialog", { name: "Retirer du départ ?" });
  await expect(sheet.getByRole("listitem")).toHaveCount(1);
  await expect(sheet.getByRole("listitem")).toContainText(gone);
  await expect(sheet.getByRole("listitem")).toContainText("Sur le podium d'un joueur");

  // « Annuler » changes nothing; applying again asks again.
  await sheet.getByRole("button", { name: "Annuler" }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: "Appliquer (4 athlètes)" }).click();
  await sheet.getByRole("button", { name: "Retirer et enregistrer" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/${tag}/depart\\?enregistre=1$`));
  const chosen = page.getByRole("region", { name: /Au départ/ });
  await expect(chosen.getByRole("listitem")).toHaveCount(4);
  await expect(chosen).toContainText(fresh);
  await expect(chosen).not.toContainText(gone);

  // The odds page no longer offers them.
  await page.goto(`/admin/${tag}/cotes`);
  await expect(main).toContainText(fresh);
  await expect(main).not.toContainText(gone);

  // The player reads everywhere that their podium is incomplete, and why (#3050).
  sql(`update profiles set is_admin = false
    where id = (select id from auth.users where email = '${email}')`);
  const why = `${gone} est forfait, remplace-la.`;
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Podiums à compléter" }).getByRole("link"),
  ).toContainText(why);
  await page.goto(`/competitions?competition=${tag}`);
  await expect(page.locator(`a[href="/epreuves/${tag}"]`)).toContainText("À compléter");
  await page.goto("/mes-pronos");
  await expect(main).toContainText(why);
  await page.goto(`/epreuves/${tag}`);
  await expect(main).toContainText("Podium incomplet");
  await expect(main).toContainText(why);
  await expect(main).not.toContainText("Podium enregistré");

  // Replaced: nothing left to say.
  await page.getByRole("button", { name: new RegExp(`^${fourth}`) }).click();
  await page.getByRole("button", { name: "Enregistrer mon podium" }).click();
  await expect(main).toContainText("Podium enregistré");
  await expect(main).not.toContainText(why);
  await page.goto("/mes-pronos?puce=poses");
  await expect(main).toContainText(fourth);

  // Another one leaves the odds while the event page is open (#3064): a change of league reads the
  // list again, their step empties, nothing incomplete is sent, and the first tap fills it.
  const league = `Ligue ${letters}`;
  sql(`with l as (
      insert into leagues (name, owner_id) select '${league}', id from auth.users
      where email = '${email}' returning id, owner_id
    ), m as (
      insert into league_members (league_id, user_id, role) select id, owner_id, 'owner' from l
    )
    insert into league_competitions (league_id, competition_id)
    select l.id, c.id from l, competitions c where c.slug = '${tag}'`);
  await page.goto(`/epreuves/${tag}`);
  const save = page.getByRole("button", { name: /Enregistrer mon podium/ });
  const secondStep = page.getByRole("button", { name: /^2e place/ });
  await expect(secondStep).toHaveAccessibleName(`2e place : ${second}`);
  sql(`update event_odds set athlete_id = (select id from athletes where slug = '${tag}-5')
    where athlete_id = (select id from athletes where slug = '${tag}-2')`);
  // The switch is an invisible input: tap its label, like the player.
  const jokers = page.getByRole("region", { name: "Sors tes jokers" });
  await jokers.getByText(league, { exact: true }).click();
  await expect(secondStep).toHaveAccessibleName("2e place : vide");
  await expect(secondStep).toHaveAttribute("aria-pressed", "true");
  await expect(save).toBeDisabled();
  await page.getByRole("button", { name: new RegExp(`^${fresh}`) }).click();
  await expect(secondStep).toHaveAccessibleName(`2e place : ${fresh}`);
  await save.click();
  await expect(main).toContainText("Podium enregistré");

  sql(`delete from leagues where name = '${league}'`);
  sql(`delete from competitions where slug = '${tag}'`);
  sql(`delete from athletes where slug like '${tag}-%'`);
});

test("a refused podium names the athlete who left and empties their step, without a reload", async ({
  page,
}) => {
  const main = mainOf(page);
  const tag = `e2e-refus-${Date.now().toString(36)}`;
  const { names } = inventedNames();
  const [first, left, third, fourth] = names as [string, string, string, string];
  const { email } = await newSignedInPlayer(page, "refus");
  openFinal(tag, names, email);
  const leave = (n: number) => {
    for (const table of ["event_odds", "entries"]) {
      sql(
        `delete from ${table} where athlete_id = (select id from athletes where slug = '${tag}-${n}')`,
      );
    }
  };

  await page.goto(`/epreuves/${tag}`);
  const step = (place: string) => page.getByRole("button", { name: new RegExp(`^${place} place`) });
  const offered = (name: string) =>
    main.getByRole("listitem").getByRole("button", { name: new RegExp(`^${name}`) });
  const save = page.getByRole("button", { name: "Enregistrer mon podium" });
  await page.getByRole("textbox", { name: first }).fill("10.91");
  await page.getByRole("textbox", { name: third }).fill("11.05");

  // An athlete of the saved podium leaves while the page is open (#3170).
  leave(2);
  await save.click();
  await expect(main.getByRole("alert")).toHaveText(`${left} est forfait, remplace-la.`);
  await expect(offered(left)).toHaveCount(0);
  await expect(step("2e")).toHaveAccessibleName("2e place : vide");
  await expect(step("1re")).toHaveAccessibleName(`1re place : ${first}`);
  await expect(step("3e")).toHaveAccessibleName(`3e place : ${third}`);
  await expect(page.getByRole("textbox", { name: first })).toHaveValue("10.91");
  await expect(page.getByRole("textbox", { name: third })).toHaveValue("11.05");

  // The step filled again, the message is gone; the one picked, never saved, leaves too.
  await offered(fourth).click();
  await expect(main.getByRole("alert")).toHaveCount(0);
  leave(4);
  await save.click();
  await expect(main.getByRole("alert")).toHaveText(
    `${fourth} n'est plus dans la liste, remplace-la.`,
  );
  await expect(step("2e")).toHaveAccessibleName("2e place : vide");

  await offered("Autre athlète").click();
  await save.click();
  await expect(main).toContainText("Podium enregistré");

  sql(`delete from competitions where slug = '${tag}'`);
  sql(`delete from athletes where slug like '${tag}-%'`);
});

test("a known athlete under another first name is asked about once, then recognised until the admin removes the spelling (#2924, #3344)", async ({
  page,
}) => {
  const tag = `e2e-prenom-${Date.now().toString(36)}`;
  const { letters } = inventedNames();
  const surname = `Zorv${letters}`;
  const { email } = await newSignedInPlayer(page, "prenom");
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test prénom ${tag}', current_date + 5, current_date + 6) returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${tag}', '100 m', 'F', now() + interval '5 days', now() + interval '5 days' from c`);
  sql(`insert into athletes (slug, name, country_code, gender)
    values ('${tag}', 'Momo ${surname}', 'FRA', 'F')`);
  try {
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${email}')`,
    );
    await passSecondFactor(page);
    const main = mainOf(page);
    const analyse = async () => {
      await page.goto(`/admin/${tag}/import`);
      await page
        .getByLabel("Colle la liste de départ")
        .fill(`${surname.toUpperCase()} Armandine;FRA;11.20`);
      await page.getByRole("button", { name: "Analyser" }).click();
    };

    await analyse();
    await expect(main.getByText("0 reconnu · 1 à confirmer · 0 nouveau")).toBeVisible();
    // A real namesake can still be created.
    const choice = page.getByLabel("Quel athlète ?");
    await choice.selectOption({ label: "Non, un autre : le créer" });
    await expect(page.getByLabel("Pays")).toHaveValue("FRA");
    await choice.selectOption({ label: `Momo ${surname} · FRA` });
    await page.getByRole("button", { name: "Appliquer (1 athlète)" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/${tag}/depart\\?enregistre=1$`));

    await analyse();
    await expect(main.getByText("1 reconnu · 0 à confirmer · 0 nouveau")).toBeVisible();
    expect(sql(`select count(*) from athletes where name ilike '%${surname}%'`)).toBe("1");

    // Linked by mistake: removed on the athlete's page, the question comes back.
    await page.goto(`/admin/athletes/${tag}`);
    const spellings = page.getByRole("region", { name: "Autres écritures du nom" });
    await expect(spellings.getByRole("listitem")).toHaveCount(1);
    await spellings.getByRole("button", { name: /^Retirer l'écriture/ }).click();
    await expect(main.getByRole("status").filter({ hasText: "Enregistré." })).toBeVisible();
    await expect(spellings).toHaveCount(0);

    await analyse();
    await expect(main.getByText("0 reconnu · 1 à confirmer · 0 nouveau")).toBeVisible();
  } finally {
    sql(`delete from competitions where slug = '${tag}'`);
    sql(`delete from athletes where slug = '${tag}'`);
  }
});

test("an athlete filed under the other sex is asked about, never created in silence (#3343)", async ({
  page,
}) => {
  const tag = `e2e-sexe-${Date.now().toString(36)}`;
  const { letters } = inventedNames();
  const name = `Camille Zorv${letters}`;
  const { email } = await newSignedInPlayer(page, "sexe");
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test sexe ${tag}', current_date + 5, current_date + 6) returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${tag}', '100 m', 'M', now() + interval '5 days', now() + interval '5 days' from c`);
  sql(`insert into athletes (slug, name, country_code, gender)
    values ('${tag}', '${name}', 'FRA', 'F')`);
  try {
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${email}')`,
    );
    await passSecondFactor(page);
    await page.goto(`/admin/${tag}/import`);
    await page.getByLabel("Colle la liste de départ").fill(`${name};FRA;10.20`);
    await page.getByRole("button", { name: "Analyser" }).click();

    await expect(mainOf(page).getByText("0 reconnu · 1 à confirmer · 0 nouveau")).toBeVisible();
    await page.getByLabel("Quel athlète ?").selectOption({ label: `${name} · FRA, une femme` });
    await page.getByRole("button", { name: "Appliquer (1 athlète)" }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/${tag}/depart\\?enregistre=1$`));
    expect(sql(`select count(*) from athletes where name = '${name}'`)).toBe("1");
  } finally {
    sql(`delete from competitions where slug = '${tag}'`);
    sql(`delete from athletes where slug = '${tag}'`);
  }
});
