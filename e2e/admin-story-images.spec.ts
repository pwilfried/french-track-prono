import { competitionDay } from "../src/domain/competition";
import { sql } from "../src/infra/contract/database";
import { passSecondFactor } from "./admin";
import { deleteCompetition } from "./competitions";
import { expect, test } from "./fixtures";
import { newPlayer, signUp } from "./players";

test("the story images of an evening are drawn for an admin only (#2620)", async ({ page }) => {
  // A competition of its own, far from any other, with one final already locked.
  const tag = `e2e-stories-${Date.now() % 1000000}`;
  const startsAt = new Date(Date.now() - 60_000);
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test stories ${tag}', current_date - 1, current_date + 1)
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${tag}-100m', '100 m', 'F', '${startsAt.toISOString()}',
           now() - interval '2 minutes'
    from c`);
  const address = (visual: string) =>
    `/admin/stories/${visual}?competition=${tag}&jour=${competitionDay(startsAt.toISOString())}`;
  const answer = async (visual: string) => {
    const response = await page.request.get(address(visual));
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    return response;
  };

  try {
    // Not one image for a visitor, a player, or an admin without their second factor.
    expect((await answer("bilan")).status()).toBe(404);
    const player = newPlayer("stories");
    await page.goto("/profil");
    await signUp(page, player);
    await page.waitForURL(/\/profil$/);
    expect((await answer("bilan")).status()).toBe(404);
    sql(
      `update profiles set is_admin = true where id = (select id from auth.users where email = '${player.email}')`,
    );
    expect((await answer("bilan")).status()).toBe(404);
    await passSecondFactor(page);

    // Without the result, nor under 30 predictions, the answer holds no figure.
    for (const visual of ["pronos", "podium", "defi", "bilan"]) {
      const response = await answer(visual);
      expect(response.status()).toBe(404);
      expect((await response.body()).length).toBe(0);
    }

    // Once every final of the evening is over, its figures are drawn.
    sql(`update events set status = 'finished' where slug = '${tag}-100m'`);
    const image = await answer("bilan");
    expect(image.status()).toBe(200);
    expect(image.headers()["content-type"]).toBe("image/png");
    const png = await image.body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
  } finally {
    deleteCompetition(tag);
  }
});
