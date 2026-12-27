import { expect, test } from "./fixtures";

import { sql } from "../src/infra/contract/database";
import { newPlayer, signUp } from "./players";

test("an animal just won is celebrated once on the profile, and can be worn", async ({ page }) => {
  const player = newPlayer("unlock");
  const slug = `e2e-unlock-${Date.now()}`;
  await page.goto("/profil");
  await signUp(page, player);
  await page.waitForURL(/\/profil$/);
  const userId = sql(`select id from profiles where pseudo = '${player.pseudo}'`);

  /** A computed final of its own, long ago, where the player scored a point. */
  const score = (discipline: string, n: number) =>
    sql(`with e as (
        insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
        select id, '${slug}-${n}', '${discipline}', 'F', '2001-06-01 1${n}:00+00', '2001-06-01 10:00+00'
        from competitions where slug = '${slug}'
        returning id, competition_id
      )
      insert into score_events (user_id, competition_id, event_id, source, points, reason)
      select '${userId}', competition_id, id, 'prediction', 1, 'e2e' from e`);

  try {
    sql(`insert into competitions (slug, name, starts_on, ends_on)
         values ('${slug}', 'Inventée ${slug}', '2001-06-01', '2001-06-02')`);
    score("Triple saut", 1);
    score("Javelot", 2);

    // Two animals the same evening: one screen.
    await page.goto("/profil");
    const unlock = page.getByRole("dialog", { name: "2 animaux sont à toi" });
    await expect(unlock).toContainText(
      "Premier point aux lancers, avec ton prono : Javelot femmes.",
    );
    await unlock.getByRole("button", { name: /^Ours/ }).click();
    await unlock.getByRole("button", { name: "Le porter" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Tu portes maintenant l'ours." }),
    ).toBeVisible();
    expect(sql(`select animal from profiles where id = '${userId}'`)).toBe("ours");

    // Shown once.
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("dialog", { name: /à toi/ })).toHaveCount(0);

    // A later one is celebrated too; « Garder » keeps the current animal.
    score("Saut à la perche", 3);
    await page.goto("/profil");
    const next = page.getByRole("dialog", { name: "Le chat est à toi" });
    await next.getByRole("button", { name: "Garder l'ours" }).click();
    await expect(next).toHaveCount(0);
    await expect
      .poll(() =>
        sql(`select 'chat' = any(seen_animals) from player_details
                       where profile_id = '${userId}'`),
      )
      .toBe("t");
    expect(sql(`select animal from profiles where id = '${userId}'`)).toBe("ours");
  } finally {
    sql(`delete from competitions where slug = '${slug}'`);
    sql(`delete from auth.users where email = '${player.email}'`, { idempotent: true });
  }
});
