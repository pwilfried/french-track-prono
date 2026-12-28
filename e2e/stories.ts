import { sql } from "../src/infra/contract/database";
import { deleteCompetition } from "./competitions";

/**
 * A competition with its finals this evening (`<tag>-100m`, then `<tag>-200m`…), each predicted by
 * the same `players`. Their addresses are not on example.test, whose accounts do not count.
 * Remove it all with `removeStoryEvening`.
 */
export function storyEvening(
  tag: string,
  {
    startsAt,
    lockAt,
    players,
    finals = 1,
  }: { startsAt: Date; lockAt: Date; players: number; finals?: number },
) {
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${tag}', 'Test stories ${tag}', current_date - 3, current_date + 5) returning id
    ), e as (
      insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
      select id, '${tag}-' || n || '00m', n || '00 m', 'F', '${startsAt.toISOString()}',
             '${lockAt.toISOString()}'
      from c, generate_series(1, ${finals}) n returning id
    ), a as (
      insert into athletes (slug, name, country_code, gender)
      select '${tag}-' || n, 'Inventée ' || n, 'FRA', 'F' from generate_series(1, 3) n
      returning id
    ), en as (
      insert into entries (event_id, athlete_id) select e.id, a.id from e, a
    ), u as (
      insert into auth.users (id, email)
      select gen_random_uuid(), '${tag}-' || n || '@players.example'
      from generate_series(1, ${players}) n returning id, email
    )
    insert into profiles (id, pseudo, age_confirmed_at)
    select id, left(split_part(email, '@', 1), 24), now() from u`);
  // Their predictions, once the rows above are there.
  sql(`insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
    select u.id, e.id, e.competition_id, a1.id, a2.id, a3.id
    from auth.users u, competitions c, events e, athletes a1, athletes a2, athletes a3
    where u.email like '${tag}-%@players.example' and c.slug = '${tag}' and e.competition_id = c.id
      and a1.slug = '${tag}-1' and a2.slug = '${tag}-2' and a3.slug = '${tag}-3'`);
}

export function removeStoryEvening(tag: string) {
  deleteCompetition(tag);
  sql(`delete from auth.users where email like '${tag}-%@players.example'`);
  sql(`delete from athletes where slug like '${tag}-%'`);
}
