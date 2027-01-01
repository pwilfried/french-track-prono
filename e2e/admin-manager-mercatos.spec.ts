import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { openAdminSection, passSecondFactor } from "./admin";
import { newPlayer, signUp } from "./players";

// The minute cron (manager-rounds) would close the stuck round before the page shows it: it is
// paused for this test and turned back on after it, even when the set-up fails (#2457). The rerun
// button does not need it.
const setRoundsJob = (active: boolean) =>
  sql(`select cron.alter_job(jobid, active := ${active}) from cron.job
       where jobname = 'manager-rounds'`);

test.afterEach(() => {
  setRoundsJob(true);
});

test("the admin sees a stuck mercato round and reruns its closing, never an amount", async ({
  page,
}) => {
  setRoundsJob(false);
  // Letters only: a digit of the tag in the league's name would pass for the amount (#3179).
  const tag = String(Date.now()).replace(/\d/g, (digit) => "abcdefghij"[Number(digit)]);
  const name = `Bloquée E2E ${tag}`;
  const owner = `Patronne ${tag}`;
  const bidder = `Enchère ${tag}`;
  sql(`with u as (
      insert into auth.users (id, email) values
        (gen_random_uuid(), 'e2e-merc-owner-${tag}@example.test'),
        (gen_random_uuid(), 'e2e-merc-bidder-${tag}@example.test')
      returning id, email
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, case when email like 'e2e-merc-owner%' then '${owner}' else '${bidder}' end, now()
    from u`);
  const athlete = sql(`insert into athletes (slug, name, country_code, gender, manager_price)
    values ('e2e-merc-${tag}', 'Merc E2E ${tag}', 'FRA', 'F', 10) returning id`);
  // The first round (48 h) ended two hours ago and the scheduled job has not closed it.
  const league = sql(`insert into manager_leagues (name, owner_id, rules, mercato_opened_at)
    select '${name}', id,
           '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 2, "nextHours": 24}}',
           now() - interval '50 hours'
    from profiles where pseudo = '${owner}'
    returning id`);
  sql(`insert into manager_members (league_id, user_id, joined_at)
    select '${league}', id, now() - interval '51 hours' from profiles
    where pseudo in ('${owner}', '${bidder}')`);
  sql(`insert into manager_bids (league_id, user_id, athlete_id, amount)
    select '${league}', id, '${athlete}', 87 from profiles where pseudo = '${bidder}'`);

  const admin = newPlayer("mercadm");
  await page.goto("/connexion?next=/admin/manager");
  await signUp(page, admin);
  sql(`update profiles set is_admin = true where pseudo = '${admin.pseudo}'`);
  await passSecondFactor(page);

  try {
    await page.goto("/admin/tableau-de-bord");
    await openAdminSection(page, "Manager");
    await page
      .getByRole("tablist", { name: "Sections Manager" })
      .getByRole("tab", { name: "Mercatos" })
      .click();
    await page.waitForURL(/\/admin\/manager\/mercatos/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mercatos");

    const stuck = page
      .getByRole("list", { name: "Tours bloqués" })
      .getByRole("listitem")
      .filter({ hasText: name });
    await expect(stuck).toContainText("Bloqué");
    await expect(stuck).toContainText("1 sur 2 ont enchéri");
    // The amount of the bid never reaches the page (#1606). 87 is no day, hour nor minute, so the
    // end of the round shown on the row never holds it.
    await expect(stuck).not.toContainText("87");

    await stuck.getByRole("button", { name: `Relancer la clôture du tour de ${name}` }).click();
    await expect(
      page.getByRole("status").filter({ hasText: /^\d+ tours? clôturés?\.$/ }),
    ).toBeVisible();
    // The round is closed: the league is under way again, no longer stuck.
    await expect(
      page.getByRole("list", { name: "Mercatos en cours" }).getByRole("listitem").filter({
        hasText: name,
      }),
    ).toContainText("En cours");
    expect(
      sql(`select count(*) from manager_rounds where league_id = '${league}' and round = 1`),
    ).toBe("1");
    expect(
      sql(`select count(*) from admin_actions a join profiles p on p.id = a.admin_id
           where p.pseudo = '${admin.pseudo}' and a.payload->>'action' = 'rerun_round'
             and a.payload->>'league' = '${league}'`),
    ).toBe("1");
  } finally {
    sql(`delete from manager_leagues where id = '${league}'`);
    sql(`delete from athletes where id = '${athlete}'`);
    sql(`delete from auth.users where email like 'e2e-merc-%-${tag}@example.test'`);
  }
});
