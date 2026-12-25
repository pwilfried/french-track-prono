import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

/** An open pentathlon on a competition of its own, two athletes entered; returns its slug. */
function createPentathlon(tag: string) {
  const slug = `e2e-pentathlon-${tag}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Mondiaux E2E ${tag}', current_date + 20, current_date + 28) returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${slug}-100m', '100 m', 'F', now() + interval '20 days', now() + interval '20 days'
      from c returning id
    ), a as (
      insert into athletes (slug, name, country_code, gender)
      values ('${slug}-tavi', 'Tavi Démo ${tag}', 'JAM', 'F'),
             ('${slug}-elea', 'Éléa Démo ${tag}', 'FRA', 'F') returning id
    )
    insert into entries (event_id, athlete_id) select e.id, a.id from e, a`);
  sql(`insert into pentathlons (competition_id, opens_on)
    select id, current_date - 2 from competitions where slug = '${slug}'`);
  sql(`insert into bonus_questions (competition_id, position, label, answer_type, choices, points,
                                    points_per_gap)
    select c.id, q.position, q.label, q.type, q.choices, 1000, q.gap
    from competitions c, (values
      (1, 'Combien de médailles pour la France ?', 'number', null::text[], 200),
      (2, 'Quel pays en tête des médailles ?', 'country', null, null),
      (3, 'Combien de records du monde ?', 'choice', array['Aucun', 'Un seul'], null),
      (4, 'Qui repart avec le plus de médailles ?', 'athlete', null, null),
      (5, 'Quelle famille offre sa première médaille ?', 'family', null, null)
    ) q(position, label, type, choices, gap) where c.slug = '${slug}'`);
  sql(`update pentathlons set published_at = now()
    where competition_id = (select id from competitions where slug = '${slug}')`);
  return slug;
}

test("a player answers the five questions from the competition page, changes one, follows them once locked, then reads the ranking (#1833, #2341)", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  const slug = createPentathlon(tag);
  try {
    // A visitor signs in and comes back to the questions.
    await page.goto(`/competitions/${slug}/pentathlon`);
    await signUp(page, newPlayer("penta"));
    await page.goto(`/competitions/${slug}`);
    const card = page
      .getByRole("region", { name: "Pour tout le championnat" })
      .getByRole("link", { name: /Le pentathlon/ });
    await expect(card).toContainText("Cinq questions sur tout le championnat.");
    await card.click();
    await expect(page).toHaveURL(new RegExp(`/competitions/${slug}/pentathlon`));

    const main = page.locator("main");
    const next = main.getByRole("button", { name: "Suivant" });
    const saved = main.getByRole("status").filter({ hasText: "Réponse enregistrée" });
    await main.getByRole("button", { name: "Un de plus" }).click();
    await expect(saved).toBeVisible();
    await next.click();
    await main.getByRole("button", { name: /Kenya/ }).click();
    await expect(saved).toBeVisible();

    // Each answer is kept on its own: back later, the first question left.
    await page.reload();
    await expect(main.getByRole("heading", { name: /records du monde/ })).toBeVisible();
    await main.getByRole("button", { name: "Un seul" }).click();
    await next.click();
    await main.getByRole("searchbox").fill("elea");
    await expect(main.getByRole("button", { name: /Tavi Démo/ })).toHaveCount(0);
    await main.getByRole("button", { name: /Éléa Démo/ }).click();
    await next.click();
    await main.getByRole("button", { name: "Lancers" }).click();
    await main.getByRole("button", { name: "Terminer" }).click();
    await expect(main.getByRole("heading", { name: "C'est enregistré" })).toBeVisible();

    await main.getByRole("button", { name: "Changer la réponse 1" }).click();
    await main.getByRole("button", { name: "Un de plus" }).click();
    await expect(saved).toBeVisible();
    await page.goto(`/competitions/${slug}`);
    await expect(card).toContainText("Tes cinq réponses sont là.");

    // The first event starts: the answers are read, no longer changed.
    sql(`update events set starts_at = now() - interval '1 minute', lock_at = now() - interval '1 minute'
      where slug = '${slug}-100m'`);
    await page.goto(`/competitions/${slug}/pentathlon`);
    const answers = main.getByRole("list", { name: "Tes cinq réponses" }).getByRole("listitem");
    await expect(main.getByText(/Tes réponses sont verrouillées\./)).toBeVisible();
    await expect(main.getByText("5 questions encore en jeu")).toBeVisible();
    await expect(answers.first()).toContainText("2");
    await expect(answers.nth(3)).toContainText(`Éléa Démo ${tag}`);
    await expect(main.getByRole("button")).toHaveCount(0);
    await expect(main.getByRole("heading", { name: "Classement" })).toHaveCount(0);

    // A first answer is validated: won at once, and the player is ranked.
    sql(`with q as (
        update bonus_questions set correct_answers = array['KEN']
        where position = 2
          and competition_id = (select id from competitions where slug = '${slug}') returning id
      )
      update bonus_answers set points_awarded = 1000 where question_id in (select id from q)`);
    await page.reload();
    await expect(answers.nth(1)).toContainText("Juste");
    await expect(main.getByText("4 questions encore en jeu")).toBeVisible();
    const ranking = main.getByRole("list", { name: "Classement du pentathlon" });
    await expect(ranking.getByRole("listitem")).toHaveText([/1er.*Toi.*1.000/]);
    await expect(main.getByText("provisoire")).toBeVisible();

    // The four others, then the final ranking.
    sql(`update bonus_questions set correct_answers = case position when 1 then array['5']
        when 3 then array['Aucun'] when 4 then array[gen_random_uuid()::text] else array['none'] end
      where position <> 2
        and competition_id = (select id from competitions where slug = '${slug}')`);
    sql(`update pentathlons set ranked_at = now()
      where competition_id = (select id from competitions where slug = '${slug}')`);
    await page.reload();
    await expect(main.getByText(/^1.000 \/ 5.000$/)).toBeVisible();
    await expect(main.getByText("1er sur 1 joueur")).toBeVisible();
    await expect(answers.first()).toContainText("Tu as dit 2");
    await expect(answers.first()).toContainText("Résultat : 5");
    await page.goto(`/competitions/${slug}/pentathlon/classement`);
    await expect(ranking.getByRole("listitem")).toHaveText([/1er.*Toi.*1.000/]);
    await page.goto(`/competitions/${slug}`);
    await expect(card).toContainText("Terminé : ton bilan et le classement.");
  } finally {
    sql(`delete from competitions where slug = '${slug}'`);
    sql(`delete from athletes where slug like '${slug}-%'`);
  }
});
