import { expect, test } from "@playwright/test";

import { sql } from "../src/infra/contract/database";
import { enterResultToday } from "./competitions";
import { newPlayer, signUp } from "./players";

test("a player who agrees appears in the ranking of their family, one who does not never does", async ({
  page,
}) => {
  // A competition of its own ending today with one event and its result: « Général » and its
  // families add up the season shown, today's then, whatever the date (#1225).
  const tag = `e2e-fam-${Date.now() % 1000000}`;
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test familles ${tag}', current_date - 3, current_date)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${tag}-100m', '100 m', 'F', now() - interval '3 days', now() - interval '3 days' - interval '1 hour'
    from c`);
  enterResultToday(`${tag}-100m`);

  // Five invented decathletes who agreed (a family is ranked from 5), and one who did not.
  for (const n of [1, 2, 3, 4, 5, 6]) {
    sql(`with u as (
        insert into auth.users (id, email, aud, role)
        values (gen_random_uuid(), '${tag}-${n}@example.test', 'authenticated', 'authenticated')
        returning id
      ), p as (
        insert into profiles (id, pseudo, bib_number, bib_color, age_confirmed_at)
        select u.id, 'Fam ${n} ${tag}'::text, ${n}, 'green', now() from u
        returning id
      )
      insert into player_details (profile_id, disciplines, family_ranking)
      select id, '{Décathlon}', ${n <= 5} from p`);
  }

  const player = newPlayer("famille");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);

  // The player ticks the decathlon and agrees, from « Choisir ma discipline » (#1342).
  await page.goto("/classement?vue=general");
  await page.getByRole("link", { name: "Choisir ma discipline ›" }).click();
  await expect(page).toHaveURL(/\/profil\/modifier\?section=discipline/);
  await page.getByText("Décathlon", { exact: true }).click();
  const agreement = page.getByRole("switch", {
    name: "Apparaître dans le classement de ma famille",
  });
  await expect(agreement).toHaveAttribute("aria-checked", "false");
  await agreement.click();
  await expect(agreement).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.waitForURL(/\/profil\?enregistre=1/);

  // Everyone scores; the one who did not agree scores the most.
  sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
    select p.id, e.competition_id, e.id, 'prediction',
           case when p.pseudo = 'Fam 6 ${tag}' then 990 when p.pseudo = '${player.pseudo}' then 950 else 900 end,
           'prediction', jsonb_build_object('reasons', '[]'::jsonb)
    from profiles p, events e
    where (p.pseudo like 'Fam _ ${tag}' or p.pseudo = '${player.pseudo}') and e.slug = '${tag}-100m'`);

  // « Épreuves combinées » is now a chip of « Général ».
  await page.goto("/classement?vue=general");
  const chips = page.getByRole("navigation", { name: "Choisir le classement" });
  await chips.getByRole("link", { name: /Épreuves combinées/ }).click();
  await expect(page).toHaveURL(/famille=renard/);
  await expect(chips.getByRole("link", { name: /Épreuves combinées/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText(/Renard · Épreuves combinées · \d+ joueurs d'accord/)).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Ta place chez les renards (épreuves combinées)" }),
  ).toBeVisible();
  const main = page.locator("main");
  await expect(main).toContainText(player.pseudo);
  await expect(main).toContainText(`Fam 1 ${tag}`);
  await expect(main).not.toContainText(`Fam 6 ${tag}`);

  // The other families are one touch away, in a sheet over the ranking.
  await chips.getByRole("button", { name: "＋ Autre famille" }).click();
  const sheet = page.getByRole("dialog", { name: "Voir une autre famille" });
  await expect(sheet.getByRole("link", { name: /Guépard/ })).toBeVisible();
  await sheet.getByRole("button", { name: "Fermer" }).click();
  await expect(sheet).toBeHidden();

  sql(`delete from competitions where slug = '${tag}'`);
  sql(`delete from auth.users where email like '${tag}-%@example.test'`);
});
