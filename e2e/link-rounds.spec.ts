import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

/** Two invented women on the start list of an event, ranked 1 and 2 of its official result. */
const runRound = (event: string, tag: string) =>
  sql(`with a as (
      insert into athletes (slug, name, country_code, gender)
      select '${event}-' || n, 'Tour ${tag} ' || n, 'FRA', 'F' from generate_series(1, 2) n
      returning id, slug
    ), en as (
      insert into entries (event_id, athlete_id)
      select e.id, a.id from events e, a where e.slug = '${event}' returning event_id, athlete_id
    )
    insert into results (event_id, athlete_id, rank, mark)
    select en.event_id, en.athlete_id, right(a.slug, 1)::int, '11.0' || right(a.slug, 1)
    from en join a on a.id = en.athlete_id`);

test("a pasted programme links its rounds, the admin chooses between two semi-finals and qualifies", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-link-${tag}`;
  sql(`insert into competitions (slug, name, starts_on, ends_on, odds_enabled, is_draft)
       values ('${slug}', 'Tours ${tag}', '2099-06-10', '2099-06-11', false, false)`);
  const player = newPlayer("rounds");
  await page.goto("/connexion");
  await signUp(page, player);
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);
  const slugOf = (round: string, last = false) =>
    sql(`select slug from events where round = '${round}'
         and competition_id = (select id from competitions where slug = '${slug}')
         order by slug ${last ? "desc" : ""} limit 1`);

  try {
    // One heat, one semi-final and the final, pasted at once: each leads to the next.
    await page.goto(`/admin/competitions/${slug}`);
    await page.getByText("Coller le programme", { exact: true }).click();
    await page
      .getByLabel("Programme (une épreuve par ligne)")
      .fill(
        [
          "2099-06-10\t18:00\t100 m\tF\tséries",
          "2099-06-10\t20:00\t100 m\tF\tdemi",
          "2099-06-11\t21:00\t100 m\tF\tfinale",
        ].join("\n"),
      );
    await page.getByRole("button", { name: "Analyser le programme" }).click();
    await page.getByRole("button", { name: /3 épreuves/ }).click();
    await expect(page.getByRole("status").filter({ hasText: "Enregistré" })).toBeVisible();
    const heat = slugOf("series");
    const semi = slugOf("semi");
    const final = slugOf("final");
    const next = page.getByRole("region", { name: "Tour suivant" });
    await page.goto(`/admin/${heat}`);
    await expect(next).toContainText(/Demi-finale 1, .*20:00/);
    await page.goto(`/admin/${final}`);
    await expect(
      page.getByText("Les pronos restent fermés : il manque le résultat de 2 tours."),
    ).toBeVisible();

    // A second semi-final: the heat waits for the choice of the admin, and the programme says so.
    await page.goto(`/admin/competitions/${slug}`);
    await page.getByText("+ Ajouter une épreuve").click();
    await page.getByLabel("Discipline").selectOption("100 m");
    await page.getByLabel("Catégorie").selectOption("F");
    await page.getByLabel("Tour").selectOption("semi");
    await page.getByLabel("Horaire (heure de Paris)").fill("2099-06-10T20:10");
    await page.getByRole("button", { name: "Ajouter l'épreuve" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Enregistré" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Série/ }).filter({ hasText: "Tour suivant à choisir" }),
    ).toBeVisible();
    const secondSemi = slugOf("semi", true);
    expect(secondSemi).not.toBe(semi);

    // Its result is in: the admin chooses the second semi-final, then qualifies the first.
    runRound(heat, tag);
    await page.goto(`/admin/${heat}`);
    await expect(page.getByRole("button", { name: "Qualifier pour le tour suivant" })).toHaveCount(
      0,
    );
    await next.getByRole("combobox").selectOption(secondSemi);
    await next.getByRole("button", { name: "Enregistrer le tour suivant" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Enregistré" })).toBeVisible();
    await expect(next.getByRole("combobox")).toHaveValue(secondSemi);
    await page.getByLabel("Nombre de qualifiés").fill("1");
    await page.getByRole("button", { name: "Qualifier pour le tour suivant" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Qualifiés ajoutés" })).toBeVisible();
    expect(
      sql(`select a.slug from entries en join athletes a on a.id = en.athlete_id
           join events e on e.id = en.event_id where e.slug = '${secondSemi}'`),
    ).toBe(`${heat}-1`);

    // The heat is corrected: its page says to check the next start list. Both qualify, the first
    // withdraws, and qualifying again leaves her out (#3169).
    const qualifyTwo = async () => {
      await page.getByLabel("Nombre de qualifiés").fill("2");
      await page.getByRole("button", { name: "Qualifier pour le tour suivant" }).click();
      await expect(page.getByRole("status").filter({ hasText: "Qualifiés ajoutés" })).toBeVisible();
    };
    const starters = () =>
      sql(`select string_agg(right(a.slug, 1), ',' order by a.slug) from entries en
           join athletes a on a.id = en.athlete_id
           join events e on e.id = en.event_id where e.slug = '${secondSemi}'`);
    await page.goto(`/admin/${heat}/performances`);
    for (const n of [1, 2]) {
      await page
        .getByRole("listitem", { name: `Tour ${tag} ${n}`, exact: true })
        .getByLabel("Place")
        .fill(`${n}`);
    }
    await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
    await page
      .getByRole("dialog", { name: "Vérifie avant d'envoyer" })
      .getByRole("button", { name: "Envoyer" })
      .click();
    await page.waitForURL(new RegExp(`/admin/${heat}\\?enregistre=1`));
    await expect(page.getByText(/^Vérifie la liste de départ du tour suivant/)).toBeVisible();
    await qualifyTwo();
    expect(starters()).toBe("1,2");
    await page.getByRole("link", { name: "Voir la liste de départ du tour suivant" }).click();
    await page.waitForURL(new RegExp(`/admin/${secondSemi}/depart$`));
    await page.getByRole("button", { name: `Retirer Tour ${tag} 1` }).click();
    await page.getByRole("button", { name: "Enregistrer la liste de départ" }).click();
    await page.waitForURL(new RegExp(`/admin/${secondSemi}/depart\\?enregistre=1$`));
    await page.goto(`/admin/${heat}`);
    await qualifyTwo();
    expect(starters()).toBe("2");

    // The final stays closed to players until both semi-finals have their result.
    const closed = page.getByText("Les pronos ouvrent quand les tours précédents sont terminés.");
    runRound(semi, tag);
    await page.goto(`/epreuves/${final}`);
    await expect(closed).toBeVisible();
    await expect(page.getByText("Perfs des tours précédents (3)")).toBeVisible();
  } finally {
    sql(`delete from events where slug like '${slug}%'`);
    sql(`delete from competitions where slug = '${slug}'`);
    sql(`delete from athletes where slug like '${slug}%'`);
  }
});
