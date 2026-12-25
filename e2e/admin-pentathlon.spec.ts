import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

/** A day of the calendar, `days` after today (UTC), as YYYY-MM-DD. */
const dayFromNow = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test("the admin sets the five pentathlon questions, sees them as a player, then publishes them (#2339)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-penta-${tag}`;
  const startsOn = dayFromNow(300);
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Mondiaux E2E ${tag}', '${startsOn}', '${startsOn}')
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${slug}-100m', '100 m', 'F', '${startsOn}T16:35:00Z', '${startsOn}T16:30:00Z'
    from c`);
  try {
    const admin = newPlayer("penta");
    await page.goto("/profil");
    await signUp(page, admin);
    await page.waitForURL(/\/profil$/);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
    );
    await passSecondFactor(page);

    // The line of the competition sheet, in « À préparer en plus ».
    await page.goto(`/admin/competitions/${slug}`);
    const extras = page.getByRole("region", { name: "À préparer en plus" });
    const line = extras.getByRole("link", { name: /Pentathlon/ });
    await expect(line).toContainText("À créer");
    await line.click();
    await expect(page.getByRole("heading", { name: "Pentathlon" })).toBeVisible();
    // The thousands separator is a narrow no-break space (U+202F), hence `\s`.
    await expect(page.getByText(/5\s000 points en tout/)).toBeVisible();

    // Zero points are refused with the question at fault; the total follows the fields.
    await page.locator("#points-0").fill("0");
    await expect(page.getByText(/4\s000 points en tout/)).toBeVisible();
    await page.getByRole("button", { name: "Publier le pentathlon" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Question 1 :" })).toBeVisible();

    await page.locator("#points-0").fill("1500");
    await page.locator("#label-0").fill("Combien de médailles pour la France à Pékin ?");
    await page.getByRole("button", { name: "Voir comme un joueur" }).click();
    await expect(page).toHaveURL(/\/pentathlon\?apercu=1/);
    await expect(page.getByText("Combien de médailles pour la France à Pékin ?")).toBeVisible();
    await expect(page.getByText("Trois ou plus")).toBeVisible();
    await page.getByRole("link", { name: "Retour au réglage" }).click();

    // The draft is kept; publishing freezes it.
    await expect(page.locator("#label-0")).toHaveValue(
      "Combien de médailles pour la France à Pékin ?",
    );
    await page.getByRole("button", { name: "Publier le pentathlon" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Pentathlon publié" })).toBeVisible();
    await expect(page.getByText(/5\s500 points en tout/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Publier le pentathlon" })).toHaveCount(0);

    await page.goto(`/admin/competitions/${slug}`);
    await expect(
      page
        .getByRole("region", { name: "À préparer en plus" })
        .getByRole("link", { name: /Pentathlon/ }),
    ).toContainText("Publié");
  } finally {
    sql(`delete from competitions where slug = '${slug}'`);
  }
});

test("the admin validates the five answers, computes the ranking, then corrects one (#2340)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-right-${tag}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Mondiaux Finis ${tag}', current_date - 2, current_date) returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${slug}-100mh', '100 m haies', 'F', now() - interval '1 day',
             now() - interval '1 day' from c returning id
    ), a as (
      insert into athletes (slug, name, country_code, gender)
      values ('${slug}-1', 'Tavi Démo ${tag}', 'JAM', 'F'),
             ('${slug}-2', 'Éléa Démo ${tag}', 'FRA', 'F') returning id
    )
    insert into entries (event_id, athlete_id) select e.id, a.id from e, a`);
  try {
    sql(`insert into results (event_id, athlete_id, rank)
      select n.event_id, n.athlete_id, right(a.slug, 1)::int
      from entries n join athletes a on a.id = n.athlete_id where a.slug like '${slug}-%'`);
    sql(`insert into pentathlons (competition_id, opens_on)
      select id, current_date - 9 from competitions where slug = '${slug}'`);
    sql(`insert into bonus_questions (competition_id, position, label, answer_type, choices, points,
                                      points_per_gap)
      select c.id, q.position, q.label, q.type, q.choices, 1000, q.gap
      from competitions c, (values
        (1, 'Combien de médailles pour la France ?', 'number', null::text[], 200),
        (2, 'Quel pays en tête des médailles ?', 'country', null, null),
        (3, 'Combien de records du monde ?', 'choice', array['Aucun', 'Un seul'], null),
        (4, 'Qui repart avec le plus de médailles ?', 'athlete', null, null),
        (5, 'Quelle famille offre sa première médaille à la France ?', 'family', null, null)
      ) q(position, label, type, choices, gap) where c.slug = '${slug}'`);
    sql(`update pentathlons set published_at = now() - interval '5 days'
      where competition_id = (select id from competitions where slug = '${slug}')`);

    const admin = newPlayer("right");
    await page.goto("/profil");
    await signUp(page, admin);
    await page.waitForURL(/\/profil$/);
    // The admin played too, two questions only: three medals for France, no world record.
    sql(`insert into bonus_answers (question_id, user_id, answer)
      select q.id, u.id, case q.position when 1 then '3' else 'Aucun' end
      from bonus_questions q join competitions c on c.id = q.competition_id, auth.users u
      where c.slug = '${slug}' and q.position in (1, 3) and u.email = '${admin.email}'`);
    const points = () =>
      sql(`select string_agg(a.points_awarded::text, ',' order by q.position)
        from bonus_answers a join bonus_questions q on q.id = a.question_id
        join competitions c on c.id = q.competition_id where c.slug = '${slug}'`);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${admin.email}')`,
    );
    await passSecondFactor(page);

    await page.goto(`/admin/competitions/${slug}`);
    await page
      .getByRole("region", { name: "À préparer en plus" })
      .getByRole("link", { name: /Pentathlon/ })
      .click();
    await expect(page.getByRole("heading", { name: "Les réponses" })).toBeVisible();
    await expect(page.getByText("1 joueur a répondu.")).toBeVisible();
    const rows = page.getByRole("list", { name: "Les cinq réponses" }).getByRole("listitem");
    const saved = page.getByRole("status").filter({ hasText: "Réponse validée" });
    const rank = page.getByRole("button", { name: "Calculer le classement final" });
    await expect(rows.nth(1)).toContainText("Jamaïque");
    await expect(rows.nth(2)).toContainText("À saisir");
    await expect(rows.nth(3)).toContainText("2 athlètes à égalité");
    await expect(rank).toBeDisabled();

    // Four proposed answers, one after the other.
    for (const [n, left] of [
      [1, 4],
      [2, 3],
      [4, 2],
      [5, 1],
    ]) {
      await page.getByRole("button", { name: `Valider la réponse ${n}` }).click();
      await expect(rows.nth(n! - 1)).toContainText("Validé");
      await expect(page.getByText(`Encore ${left} réponse`)).toBeVisible();
    }
    await expect(saved).toBeVisible();
    // The world records are typed.
    await page.getByRole("link", { name: "Saisir la réponse 3" }).click();
    await page.getByRole("checkbox", { name: "Aucun" }).check();
    await page.getByRole("button", { name: "Valider la réponse" }).click();
    await expect(rows.nth(2)).toContainText("Validé");
    // One medal instead of three: two gaps of 200 points.
    expect(points()).toBe("600,1000");

    await rank.click();
    await expect(
      page.getByRole("status").filter({ hasText: "Classement final calculé." }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Relancer le calcul" }).click();
    await expect(page.getByText(/Classement final calculé le/)).toBeVisible();
    expect(points()).toBe("600,1000");

    // A correction gives new points and is noted in the Historique.
    await page.getByRole("link", { name: "Corriger la réponse 1" }).click();
    await page.getByLabel("La bonne réponse, un nombre").fill("2");
    await page.getByRole("button", { name: "Valider la réponse" }).click();
    await expect(rows.first()).toContainText("Les résultats donnent maintenant : 1.");
    expect(points()).toBe("800,1000");
    await page.goto("/admin/historique?type=results");
    await expect(page.getByText("question 1 de 1 à 2").first()).toBeVisible();
    await expect(page.getByText("question 2 de rien à Jamaïque").first()).toBeVisible();
  } finally {
    sql(`delete from competitions where slug = '${slug}'`);
    sql(`delete from athletes where slug like '${slug}-%'`);
  }
});
