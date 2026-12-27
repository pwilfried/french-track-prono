import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

const EVENTS = [
  { key: "100m", discipline: "100 m", gender: "F" },
  { key: "1500m", discipline: "1500 m", gender: "M" },
  { key: "longueur", discipline: "Saut en longueur", gender: "F" },
] as const;
const PRICES = [15, 12, 10, 7, 4];

test("a player sees the points of a locked Manager express evening and its ranking, then « Mes ligues »", async ({
  page,
}) => {
  // A failed run leaves its competition and athletes behind (pre-production is never reset).
  sql(`delete from competitions where slug like 'e2e-express-rank-%';
       delete from athletes where slug like 'e2e-express-rank-%'`);
  const tag = `${Date.now() % 1000000}`;
  const slug = `e2e-express-rank-${tag}`;
  const competitionId = sql(`insert into competitions (slug, name, starts_on, ends_on, city)
    values ('${slug}', 'Soirée Classement ${tag}', current_date, current_date, 'Lisbonne')
    returning id`);
  const eveningId = sql(`insert into express_evenings (competition_id, budget, event_count)
    values ('${competitionId}', 30, 3) returning id`);
  const names = EVENTS.map((e, i) => {
    const eventId =
      sql(`insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      values ('${competitionId}', '${slug}-${e.key}', '${e.discipline}', '${e.gender}',
              now() - interval '1 hour' + interval '15 minutes' * ${i},
              now() - interval '1 hour' + interval '15 minutes' * ${i})
      returning id`);
    sql(`insert into express_events (evening_id, event_id, position)
      values ('${eveningId}', '${eventId}', ${i + 1})`);
    sql(`with a as (
        insert into athletes (slug, name, country_code, gender)
        select 'e2e-express-rank-${tag}-${e.key}-' || n, 'Classement ${tag} ${e.key} ' || n, 'FRA', '${e.gender}'
        from generate_series(1, ${PRICES.length}) n
        returning id
      )
      insert into entries (event_id, athlete_id) select '${eventId}', id from a`);
    sql(`insert into express_prices (evening_id, event_id, athlete_id, price)
      select '${eveningId}', '${eventId}', a.id, (array[${PRICES.join(",")}])[split_part(a.slug, '-', 6)::int]
      from athletes a where a.slug like 'e2e-express-rank-${tag}-${e.key}-%'`);
    return PRICES.map((_, n) => `Classement ${tag} ${e.key} ${n + 1}`);
  });
  // Published and locked: its first event has started.
  sql(`update express_evenings set published_at = now(),
         lock_at = (select min(starts_at) from events where competition_id = '${competitionId}')
       where id = '${eveningId}'`);
  // A team saved before the lock: [athlete number per event], its credits from the frozen prices.
  const saveTeam = (email: string, numbers: [number, number, number]) =>
    sql(`with u as (select id from auth.users where email = '${email}'),
      picks as (
        select e.id as event_id, a.id as athlete_id, x.price
        from unnest(array['${EVENTS.map((e) => e.key).join("','")}'], array[${numbers.join(",")}])
          as t(key, n)
        join events e on e.slug = '${slug}-' || t.key
        join athletes a on a.slug = 'e2e-express-rank-${tag}-' || t.key || '-' || t.n
        join express_prices x on x.evening_id = '${eveningId}' and x.event_id = e.id
                             and x.athlete_id = a.id
      ), team as (
        insert into express_teams (evening_id, user_id, spent)
        select '${eveningId}', u.id, (select sum(price) from picks) from u returning user_id
      )
      insert into express_picks (evening_id, user_id, event_id, athlete_id)
      select '${eveningId}', team.user_id, event_id, athlete_id from team, picks`);
  const fictional = (who: string) => {
    const email = `e2e-express-${who}-${tag}@example.test`;
    sql(`with u as (
        insert into auth.users (id, email) values (gen_random_uuid(), '${email}') returning id
      )
      insert into profiles (id, pseudo, age_confirmed_at)
      select id, 'Soir ${who} ${tag}', now() from u`);
    return { email, pseudo: `Soir ${who} ${tag}` };
  };
  const place = (event: number, n: number, rank: number) =>
    sql(`insert into event_performances (event_id, athlete_id, status, place, mark)
      select e.id, a.id, 'ok', ${rank}, '10.00' from events e, athletes a
      where e.slug = '${slug}-${EVENTS[event]!.key}'
        and a.slug = 'e2e-express-rank-${tag}-${EVENTS[event]!.key}-${n}'`);
  const evening = `/manager/express/${eveningId}`;
  const friend = fictional("ami");
  const stranger = fictional("autre");
  const player = newPlayer("exprank");

  try {
    // A visitor is asked to sign in to see the ranking.
    await page.goto(evening);
    await page.getByRole("link", { name: "Me connecter" }).click();
    await signUp(page, player);
    // The player and the friend share a predictions league; the stranger shares none.
    sql(`with u as (select id from auth.users where email = '${player.email}'),
      l as (insert into leagues (name, owner_id) select 'Ligue Soir ${tag}', id from u
            returning id, owner_id)
      insert into league_members (league_id, user_id, role)
      select id, owner_id, 'owner'::league_role from l
      union all select l.id, f.id, 'member'::league_role from l, auth.users f where f.email = '${friend.email}'`);
    // 15 + 10 + 4 = 29 credits for the player, 12 + 12 + 4 = 28 for the friend.
    saveTeam(player.email, [1, 3, 5]);
    saveTeam(friend.email, [2, 2, 5]);
    saveTeam(stranger.email, [5, 5, 5]);
    // The 100 m and the 1500 m are run; the long jump is still to come.
    place(0, 1, 1);
    place(0, 2, 2);
    place(1, 2, 1);
    place(1, 3, 2);

    await page.goto(evening);
    // 10 + 7: the same points as the friend, who spent fewer credits.
    await expect(page.getByRole("heading", { name: "17 points" })).toBeVisible();
    await expect(
      page.getByText("2e sur 3 ce soir à Lisbonne, il reste une épreuve."),
    ).toBeVisible();
    const team = page.getByRole("list", { name: "Mon équipe" });
    await expect(team.getByRole("listitem").filter({ hasText: names[0]![0]! })).toContainText(
      "+10",
    );
    await expect(team.getByRole("listitem").filter({ hasText: names[1]![2]! })).toContainText("2e");

    const ranking = page.getByRole("tabpanel");
    const friendLine = ranking.getByRole("listitem").filter({ hasText: friend.pseudo });
    const myLine = ranking.getByRole("listitem").filter({ hasText: "Toi" });
    await expect(friendLine).toContainText("28 crédits");
    await expect(myLine).toContainText("29 crédits");
    await expect(myLine).toContainText("17 pts");
    await expect(ranking.getByRole("listitem").filter({ hasText: stranger.pseudo })).toContainText(
      "0 pt",
    );

    // « Mes ligues »: the friend stays, the stranger goes.
    await page.getByRole("tab", { name: "Mes ligues" }).click();
    await expect(page).toHaveURL(/vue=ligues/);
    await expect(page.getByRole("tab", { name: "Mes ligues" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(ranking.getByText(friend.pseudo)).toBeVisible();
    await expect(ranking.getByText(stranger.pseudo)).toHaveCount(0);

    // The friend's line opens their team, with what each athlete brings; a tap closes it.
    const friendLink = ranking.getByRole("link").filter({ hasText: friend.pseudo });
    await friendLink.click();
    await expect(page).toHaveURL(/joueur=/);
    await expect(friendLink).toHaveAttribute("aria-expanded", "true");
    const friendTeam = page.getByRole("list", { name: `Équipe de ${friend.pseudo}` });
    await expect(friendTeam.getByRole("listitem").filter({ hasText: names[0]![1]! })).toContainText(
      "+7",
    );
    await expect(friendTeam.getByRole("listitem").filter({ hasText: names[1]![1]! })).toContainText(
      "+10",
    );
    await friendLink.click();
    await expect(friendTeam).toHaveCount(0);

    // A corrected result changes the points at once.
    sql(`update event_performances set place = 6
      where athlete_id = (select id from athletes
                          where slug = 'e2e-express-rank-${tag}-100m-1')`);
    await page.reload();
    await expect(page.getByRole("heading", { name: "8 points" })).toBeVisible();

    // The long jump is cancelled (#2763): no longer left to run, and the athlete's line says so.
    sql(`update events set status = 'finished', cancelled_at = now(), cancel_reason = 'weather'
      where slug = '${slug}-longueur'`);
    await page.reload();
    await expect(
      page.getByText("2e sur 3 ce soir à Lisbonne, plus aucune épreuve à courir."),
    ).toBeVisible();
    await expect(team.getByRole("listitem").filter({ hasText: names[2]![4]! })).toContainText(
      "annulée",
    );
  } finally {
    deleteCompetition(slug);
    sql(
      `delete from athletes where slug like 'e2e-express-rank-${tag}-%';
      delete from auth.users where email in ('${friend.email}', '${stranger.email}',
                                             '${player.email}')`,
      { idempotent: true },
    );
  }
});
