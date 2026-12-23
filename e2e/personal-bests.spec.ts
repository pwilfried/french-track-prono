import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { deleteCompetition } from "./competitions";
import { newPlayer, signUp } from "./players";

test("a player sees their own PBs from the profile, another player never does (#1828)", async ({
  page,
  browser,
}) => {
  // Two finals of the 1500 m in a competition of its own: Rabat a month ago, Liévin tonight.
  const tag = `e2e-pb-${Date.now() % 1000000}`;
  sql(`with c as (
      insert into competitions (slug, name, city, starts_on, ends_on)
      values ('${tag}', 'Test PB ${tag}', 'Ville PB ${tag}', current_date - 30, current_date)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${tag}-' || n, '1500 m', g, at, at - interval '1 hour'
    from c, (values (1, 'F', now() - interval '30 days'), (2, 'M', now() - interval '1 minute'))
         as x(n, g, at)`);
  const player = newPlayer("pb");
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);

  // Before the first final: what makes a PB.
  await page.getByRole("link", { name: /Mes PB/ }).click();
  await page.waitForURL(/\/profil\/pb$/);
  await expect(
    page.getByText(/Ton premier score dans une discipline devient ton PB/),
  ).toBeVisible();

  // 4 points a month ago, 12 tonight (women and men together): the PB is 12, and new.
  const score = (n: number, points: number) =>
    sql(`insert into score_events (user_id, competition_id, event_id, source, points, reason)
      select u.id, e.competition_id, e.id, 'prediction', ${points}, 'prediction'
      from auth.users u, events e
      where u.email = '${player.email}' and e.slug = '${tag}-${n}'`);
  score(1, 4);
  score(2, 12);
  await page.goto("/profil");
  await expect(
    page.getByRole("link", { name: /Mes PB.*1 discipline, le dernier au 1500 m/ }),
  ).toBeVisible();
  await page.goto("/profil/pb");
  const middle = page.getByRole("region", { name: "Demi-fond et fond" });
  await middle.getByRole("link", { name: /^1500 m, PB 12\spts, nouveau PB$/ }).click();
  await page.waitForURL(/\/profil\/pb\/discipline\?nom=1500/);
  await expect(page.getByRole("heading", { level: 1, name: "1500 m" })).toBeVisible();
  await expect(page.getByText("2 finales jouées, femmes et hommes")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Tes dernières finales" }).getByRole("listitem"),
  ).toHaveCount(2);

  // Another player opens the same page: nothing of the first player's PBs.
  const other = await (await browser.newContext()).newPage();
  await other.goto("/profil/pb/discipline?nom=1500%20m");
  await signUp(other, newPlayer("pb-other"));
  await other.goto("/profil/pb/discipline?nom=1500%20m");
  await expect(
    other.getByText("Tu n'as pas encore de score sur une finale de cette discipline."),
  ).toBeVisible();
  await other.goto("/profil/pb");
  await expect(other.getByRole("link", { name: /1500 m, PB/ })).toHaveCount(0);
  await other.context().close();

  deleteCompetition(tag);
});
