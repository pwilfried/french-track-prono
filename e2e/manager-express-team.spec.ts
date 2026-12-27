import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

const EVENTS = [
  { key: "100m", discipline: "100 m", gender: "F", label: /^100\sm femmes$/ },
  { key: "1500m", discipline: "1500 m", gender: "M", label: /^1500\sm hommes$/ },
  {
    key: "longueur",
    discipline: "Saut en longueur",
    gender: "F",
    label: /^Saut en longueur femmes$/,
  },
] as const;
const PRICES = [15, 12, 10, 7, 4];

test("a visitor builds a Manager express team, signs in to validate it, then changes it", async ({
  page,
}) => {
  // A failed run leaves its competition and athletes behind (pre-production is never reset).
  sql(`delete from competitions where slug like 'e2e-express-team-%';
       delete from athletes where slug like 'e2e-express-team-%'`);
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-express-team-${tag}`;
  const competitionId = sql(`insert into competitions (slug, name, starts_on, ends_on)
    values ('${slug}', 'Soirée Équipe ${tag}', current_date + 10, current_date + 10) returning id`);
  // The evening as the admin publishes it (#2039): 30 credits, three events, five priced athletes.
  const eveningId = sql(`insert into express_evenings (competition_id, budget, event_count)
    values ('${competitionId}', 30, 3) returning id`);
  const names = EVENTS.map((e, i) => {
    const eventId =
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      values ('${competitionId}', '${slug}-${e.key}', '${e.discipline}', '${e.gender}',
              now() + interval '10 days' + interval '15 minutes' * ${i},
              now() + interval '10 days' + interval '15 minutes' * ${i})
      returning id`);
    sql(`insert into express_events (evening_id, event_id, position)
      values ('${eveningId}', '${eventId}', ${i + 1})`);
    sql(`with a as (
        insert into athletes (slug, name, country_code, gender)
        select 'e2e-express-team-${tag}-${e.key}-' || n, 'Équipe ${tag} ${e.key} ' || n, 'FRA', '${e.gender}'
        from generate_series(1, ${PRICES.length}) n
        returning id
      )
      insert into entries (event_id, athlete_id) select '${eventId}', id from a`);
    sql(`insert into express_prices (evening_id, event_id, athlete_id, price)
      select '${eveningId}', '${eventId}', a.id, (array[${PRICES.join(",")}])[split_part(a.slug, '-', 6)::int]
      from athletes a where a.slug like 'e2e-express-team-${tag}-${e.key}-%'`);
    return PRICES.map((_, n) => `Équipe ${tag} ${e.key} ${n + 1}`);
  });
  sql(`update express_evenings set published_at = now(),
         lock_at = (select min(starts_at) from events where competition_id = '${competitionId}')
       where id = '${eveningId}'`);
  const evening = `/manager/express/${eveningId}`;
  const choose = (event: number, n: number) =>
    page
      .getByRole("region", { name: EVENTS[event]!.label })
      .getByRole("button", { name: `Choisir ${names[event]![n - 1]}, ${PRICES[n - 1]} crédits` });

  try {
    // A visitor sees the evening and its prices, read from the evening's settings.
    await page.goto(evening);
    await expect(page.getByText(/Choisis 3 athlètes pour 30 crédits/)).toBeVisible();
    await choose(0, 1).click();
    await choose(1, 1).click();
    await choose(2, 3).click();
    await expect(page.getByText("10 crédits de trop")).toBeVisible();
    await expect(page.getByRole("button", { name: "Équipe trop chère" })).toBeDisabled();

    // Cheaper athletes in two events: 15 + 10 + 4 = 29 credits.
    await choose(1, 3).click();
    await choose(2, 5).click();
    await expect(page.getByText("Il te reste 1 crédit")).toBeVisible();
    await expect(choose(1, 3)).toHaveAttribute("aria-pressed", "true");
    await expect(choose(1, 1)).toHaveAttribute("aria-pressed", "false");

    // An account is asked to validate; the team comes back after the sign-up.
    await page.getByRole("link", { name: "Me connecter pour valider" }).click();
    await signUp(page, newPlayer("express"));
    await page.waitForURL((url) => url.pathname === evening);
    await expect(choose(0, 1)).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Valider mon équipe" }).click();

    await expect(page.getByRole("heading", { name: "Ton équipe est prête" })).toBeVisible();
    const team = page.getByRole("list", { name: "Mon équipe" });
    await expect(team).toContainText(names[0]![0]!);
    await expect(page.getByText(/29 crédits dépensés\./)).toBeVisible();

    // The link to the evening can be shared before the lock, with the scale of the places.
    await expect(page.getByRole("button", { name: "Partager le lien" })).toBeVisible();
    await expect(page.getByText(/Barème : /)).toBeVisible();

    // Changeable until the lock.
    await page.getByRole("link", { name: "Changer mon équipe" }).click();
    await expect(choose(2, 5)).toHaveAttribute("aria-pressed", "true");
    await choose(0, 2).click();
    await page.getByRole("button", { name: "Valider mon équipe" }).click();
    await expect(page.getByText(/26 crédits dépensés\./)).toBeVisible();
    expect(
      sql(
        `select count(*) || ' ' || min(spent) from express_teams where evening_id = '${eveningId}'`,
      ),
    ).toBe("1 26");

    // An event cancelled before the lock (#2763) is said in the team and in the lists.
    sql(`update events set status = 'finished', cancelled_at = now(), cancel_reason = 'weather'
      where slug = '${slug}-longueur'`);
    await page.goto(evening);
    await expect(team.getByRole("listitem").filter({ hasText: names[2]![4]! })).toContainText(
      "annulée, rapporte 0 point",
    );
    await page.getByRole("link", { name: "Changer mon équipe" }).click();
    await expect(page.getByRole("region", { name: EVENTS[2].label })).toContainText(
      "annulée, rapporte 0 point",
    );

    // The home offers an open evening in its « Manager » block, with no Manager league
    // (another test's evening may be the one shown: only its presence is checked).
    await page.goto("/");
    await expect(
      page
        .getByRole("region", { name: "Manager", exact: true })
        .getByRole("link", { name: /express/i }),
    ).toBeVisible();
  } finally {
    deleteCompetition(slug);
    sql(`delete from athletes where slug like 'e2e-express-team-${tag}-%'`, { idempotent: true });
  }
});
