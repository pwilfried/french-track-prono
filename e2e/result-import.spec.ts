import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

test("the admin pastes a World Athletics results table: the sheet is pre-filled, then saving scores the predictions", async ({
  page,
}) => {
  const tag = `${Date.now() % 1000000}`;
  // An accent in the base, none in the pasted table; the surnames carry the tag to stay unique.
  const athletes = [
    { name: `Élodie Brévan${tag}`, pasted: `Elodie BREVAN${tag}` },
    { name: `Sacha Morel${tag}`, pasted: `Sacha MOREL${tag}` },
    { name: `Inès Garnier${tag}`, pasted: `Ines GARNIER${tag}` },
    { name: `Lou Perrin${tag}`, pasted: `Lou PERRIN${tag}` },
  ];
  const ids = athletes.map((a, n) =>
    sql(`insert into athletes (slug, name, country_code, gender)
         values ('e2e-paste-${n}-${tag}', '${a.name}', 'FRA', 'F') returning id`),
  );
  for (const id of ids) {
    sql(`insert into athlete_disciplines (athlete_id, discipline, is_primary)
         values ('${id}', '100 m', true)`);
  }
  const competition = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('paste-${tag}', 'Meeting Collé ${tag}', current_date, current_date + 1) returning id`);
  const slug = `paste-100-${tag}`;
  const event =
    sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    values ('${competition}', '${slug}', '100 m', 'F', now() + interval '1 day',
            now() + interval '1 day') returning id`);
  sql(`insert into entries (event_id, athlete_id)
       select '${event}', id from athletes where slug like 'e2e-paste-_-${tag}'`);

  const admin = newPlayer("paste-admin");
  await page.goto("/connexion");
  await signUp(page, admin);
  const adminId = sql(`select id from auth.users where email = '${admin.email}'`);
  sql(`insert into predictions (user_id, event_id, p1, p2, p3)
       values ('${adminId}', '${event}', '${ids[0]}', '${ids[1]}', '${ids[2]}')`);
  sql(`update events set starts_at = now() - interval '1 hour', lock_at = now() - interval '1 hour'
       where id = '${event}'`);
  // #3027: a Manager express evening plays the event, and scores its first six.
  sql(`with v as (
      insert into express_evenings (competition_id) values ('${competition}') returning id
    )
    insert into express_events (evening_id, event_id, position) select id, '${event}', 1 from v`);
  sql(`update express_evenings set published_at = now(), lock_at = now() - interval '1 hour'
       where competition_id = '${competition}'`);
  sql(`update profiles set is_admin = true where id = '${adminId}'`);
  await passSecondFactor(page);

  await page.goto(`/admin/${slug}/performances`);

  // Four athletes at the start: four places to enter, not only the podium.
  const places = page.getByRole("status").filter({ hasText: "saisis les six premiers" });
  await expect(places).toContainText("Manager express");
  await expect(places).toContainText("Il manque les 1re, 2e, 3e et 4e places");
  await expect(page.getByText("le podium suffit")).toHaveCount(0);

  // #2382: nobody ranked is refused, and leads to the cancellation of the event.
  const card = (name: string) => page.getByRole("listitem", { name, exact: true });
  for (const { name } of athletes) await card(name).getByLabel("Statut").selectOption("dnf");
  await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Personne n'est classé" })).toBeVisible();
  await page.getByRole("link", { name: "Annuler l'épreuve" }).click();
  await expect(page.getByRole("button", { name: "L'épreuve n'a pas eu lieu" })).toBeVisible();
  await page.goto(`/admin/${slug}/performances`);

  await page.getByText("Coller les résultats").click();
  const [a, b, c, d] = athletes.map((x) => x.pasted) as [string, string, string, string];
  await page
    .getByLabel("Tableau de résultats")
    .fill(
      [
        "100 Metres Women - Final",
        "Wind: +0.4 m/s",
        "POS\tBIB\tATHLETE\tCOUNTRY\tMARK",
        `1\t4\t${a}\tFRA\t10.92\tPB`,
        `2\t5\t${b}\tFRA\t11.01`,
        `3\t3\t${c}\tFRA\t11.05\tSB`,
        `4\t6\tSomeone ELSE${tag}\tUSA\t11.10`,
        `\t2\t${d}\tFRA\tDNF`,
      ].join("\n"),
    );
  await page.getByRole("button", { name: "Pré-remplir la feuille" }).click();
  await expect(page.getByText("4 athlètes pré-remplis.")).toBeVisible();
  await expect(page.getByText("1 ligne non reconnue :")).toBeVisible();
  await expect(page.getByText(`Someone ELSE${tag} (USA)`)).toBeVisible();

  // The sheet is pre-filled, nothing is saved yet.
  await expect(card(athletes[0]!.name).getByLabel("Place")).toHaveValue("1");
  await expect(card(athletes[0]!.name).getByLabel("Marque", { exact: true })).toHaveValue("10.92");
  await expect(card(athletes[0]!.name).getByLabel("Record perso")).toBeChecked();
  await expect(card(athletes[3]!.name).getByLabel("Statut")).toHaveValue("dnf");
  expect(sql(`select count(*) from results where event_id = '${event}'`)).toBe("0");

  // #3027: the check still warns of a 4th place left out; an athlete out of the race takes none.
  await expect(places).toContainText("Aucune place ne manque");
  await card(athletes[3]!.name).getByLabel("Statut").selectOption({ label: "Non saisi" });
  await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
  const check = page.getByRole("dialog", { name: "Vérifie avant d'envoyer" });
  await expect(check.getByText("Il manque la 4e place")).toBeVisible();
  await check.getByRole("button", { name: "Corriger" }).click();
  await card(athletes[3]!.name).getByLabel("Statut").selectOption("dnf");

  // #1303: nothing is sent before the check, then « Envoyer ».

  await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();

  await page

    .getByRole("dialog", { name: "Vérifie avant d'envoyer" })

    .getByRole("button", { name: "Envoyer" })

    .click();
  await page.waitForURL(new RegExp(`/admin/${slug}\\?enregistre=1$`));
  await expect(page.getByText("Points calculés pour 1 joueur.")).toBeVisible();
  expect(
    sql(`select string_agg(r.rank::text, ',' order by r.rank) from results r
         where r.event_id = '${event}'`),
  ).toBe("1,2,3");
  expect(
    sql(`select sum(points) > 0 from score_events where user_id = '${adminId}'
         and event_id = '${event}' and source = 'prediction'`),
  ).toBe("t");

  // #2382: nobody ranked is refused; a result once stored is corrected, not cancelled.
  await page.goto(`/admin/${slug}/performances`);
  for (const { name } of athletes) await card(name).getByLabel("Statut").selectOption("dnf");
  await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Personne n'est classé" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Annuler l'épreuve" })).toBeHidden();

  // Two ranked athletes: a warning, then the places taken count.
  for (const [n, name] of [athletes[0]!.name, athletes[1]!.name].entries()) {
    await card(name).getByLabel("Statut").selectOption("ok");
    await card(name)
      .getByLabel("Place")
      .fill(String(n + 1));
  }
  await page.getByRole("button", { name: "Vérifier avant d'envoyer" }).click();
  const review = page.getByRole("dialog", { name: "Vérifie avant d'envoyer" });
  await expect(review.getByText("Podium incomplet")).toBeVisible();
  await expect(review.getByRole("listitem").filter({ hasText: "Personne" })).toBeVisible();
  await review.getByRole("button", { name: "Envoyer" }).click();
  await page.waitForURL(new RegExp(`/admin/${slug}\\?enregistre=1$`));
  await expect(page.getByText("Points calculés pour 1 joueur.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Recalculer/ })).toBeVisible();

  // The player reads why the 3rd place earns nothing.
  await page.goto(`/epreuves/${slug}`);
  await expect(
    page.getByText("Deux athlètes classées seulement : la 3e place ne rapporte rien."),
  ).toBeVisible();

  sql(`delete from competitions where id = '${competition}'`);
  sql(`delete from athletes where slug like 'e2e-paste-_-${tag}'`);
});
