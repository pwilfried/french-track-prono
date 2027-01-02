import { expect, mainOf, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { deleteCompetition } from "./competitions";
import { newPlayer, newSignedInPlayer, signUp } from "./players";

test("an admin builds the start list of a final of eight athletes in less than a minute", async ({
  page,
}) => {
  // A women's event of the competition with no start list yet, far enough not to be picked by
  // the other journeys.
  const slug = `e2e-start-list-${Date.now() % 1000000}`;
  sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${slug}', '100 m', 'F', now() + interval '60 days', now() + interval '59 days'
    from competitions where slug = 'ultimate-championship-2026'`);
  const player = newPlayer("depart");

  await page.goto(`/epreuves/${slug}`);
  // An empty start list shows one neutral line, never the old test-data notice (#803).
  await expect(page.getByText("La liste de départ n'est pas encore connue.")).toBeVisible();
  await expect(page.getByText(/jeu de test/)).toHaveCount(0);
  await mainOf(page).getByRole("link", { name: "Se connecter", exact: true }).click();
  await signUp(page, player);
  await page.waitForURL(new RegExp(`/epreuves/${slug}$`));
  sql(
    `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
  );
  await passSecondFactor(page);

  const started = Date.now();
  await page.goto(`/admin/${slug}`);
  await page.getByRole("link", { name: "Modifier la liste" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Liste de départ");

  // Without a search, the athletes of the 100 m are offered first (#301).
  await expect(page.getByText(/^Athlètes du 100 m \(\d+\)$/)).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Athlètes trouvés" }).getByRole("button").first(),
  ).toBeVisible();

  // "ric" puts Richardson first; she joins the start list with her season best.
  const search = page.getByRole("searchbox", { name: "Rechercher un athlète" });
  const matches = page.getByRole("list", { name: "Athlètes trouvés" }).getByRole("button");
  await search.fill("ric");
  await expect(matches.first()).toContainText("Richardson");
  await matches.first().click();
  await page.getByLabel("Meilleure marque de la saison de Sha'Carri Richardson").fill("10.71");

  // Adding her twice shows a message and adds nothing.
  await matches.first().click();
  await expect(mainOf(page).getByRole("alert")).toContainText("déjà au départ");

  // Every other 100 m runner, from the list offered without a search (#307: only them).
  await search.fill("");
  const offered = await matches.count();
  let total = 1;
  for (let index = 0; index < offered; index++) {
    const match = matches.nth(index);
    if ((await match.textContent())?.includes("Au départ")) continue;
    await match.click();
    total++;
  }
  await expect(page.getByRole("region", { name: /Au départ/ })).toContainText(`${total} / 200`);
  // A man is never offered on a women's event, even when searched for.
  await search.fill("Bednarek");
  await expect(page.getByText("Aucun athlète ne correspond.")).toBeVisible();

  await page.getByRole("button", { name: "Enregistrer la liste de départ" }).click();
  await expect(page.getByRole("status")).toContainText(`${total} athlète`);
  expect(Date.now() - started).toBeLessThan(60_000);

  // Back to a player to look at the public pages as they see them.
  sql(
    `update profiles set is_admin = false where id = (select id from auth.users where email = '${player.email}')`,
  );
  // Players see the start list on the event page.
  // The loading skeleton is a second <main> for a moment: look for the name itself.
  await page.goto(`/epreuves/${slug}`);
  await expect(page.getByText("Sha'Carri Richardson").first()).toBeVisible();
  await expect(page.getByText(/jeu de test/)).toHaveCount(0);

  // A visitor sees the start list ordered by season best, and says so (#939): Richardson, the
  // only one with a mark, comes first.
  await page.context().clearCookies();
  await page.goto(`/epreuves/${slug}`);
  await expect(page.getByText("Par meilleure marque de la saison")).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Liste de départ" }).getByRole("listitem").first(),
  ).toContainText("Sha'Carri Richardson");

  sql(`delete from events where slug = '${slug}'`);
});

test("an admin takes an athlete off an imported final of 90 entrants", async ({ page }) => {
  // A final as a program PDF makes it (#3354): more entrants than one screen shows.
  const tag = `e2e-marathon-${Date.now().toString(36)}`;
  const { email } = await newSignedInPlayer(page, "marathon");
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test ${tag}', current_date + 60, current_date + 61) returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${tag}', '100 m', 'F', now() + interval '60 days', now() + interval '60 days'
      from c returning id
    ), a as (
      insert into athletes (slug, name, country_code, gender)
      select '${tag}-' || n, 'Inventée ${tag} N' || lpad(n::text, 2, '0'), 'FRA', 'F'
      from generate_series(1, 90) n
      returning id
    )
    insert into entries (event_id, athlete_id) select e.id, a.id from e, a`);
  sql(`update profiles set is_admin = true
    where id = (select id from auth.users where email = '${email}')`);
  await passSecondFactor(page);

  await page.goto(`/admin/${tag}/depart`);
  const chosen = page.getByRole("region", { name: /Au départ/ });
  await expect(chosen).toContainText("90 / 200");
  await expect(chosen.getByRole("listitem")).toHaveCount(24);
  await chosen.getByRole("button", { name: "Voir plus (66)" }).click();
  await expect(chosen.getByRole("listitem")).toHaveCount(48);

  const gone = `Inventée ${tag} N90`;
  const filter = chosen.getByRole("searchbox", { name: "Chercher dans la liste de départ" });
  await filter.fill(gone);
  await expect(chosen.getByRole("listitem")).toHaveCount(1);
  await chosen.getByRole("button", { name: `Retirer ${gone}` }).click();
  await expect(chosen).toContainText("89 / 200");
  // The lines out of sight are saved too.
  await page.getByRole("button", { name: "Enregistrer la liste de départ" }).click();
  await expect(
    mainOf(page).getByRole("status").filter({ hasText: "Liste de départ enregistrée" }),
  ).toContainText("89 athlètes");
  await filter.fill(gone);
  await expect(chosen.getByText("Aucun athlète ne correspond.")).toBeVisible();

  deleteCompetition(tag);
  sql(`delete from athletes where slug like '${tag}-%'`);
});
