import { onPreprod, sql } from "../src/infra/contract/database";

/**
 * A coming competition of its own (SQL), with one 100 m locked in `days` days, for a test that
 * creates a league: a league is created only on a competition not finished (#614). Its event is
 * `${slug}-100m`. Returns its slug; delete it at the end with `deleteCompetition`.
 */
export function comingCompetition(slug: string, days = 340): string {
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', 'Test ${slug}', current_date + ${days}, current_date + ${days + 1})
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${slug}-100m', '100 m', 'F', now() + interval '${days} days',
           now() + interval '${days} days'
    from c`);
  return slug;
}

/**
 * An official result for the event of a competition ending today: the rankings and the profile
 * then show today's athletics season, whatever the date (#1225: the season shown is the latest one
 * with a result, and none comes after today's). Deleting the competition deletes the result.
 */
export function enterResultToday(eventSlug: string) {
  sql(`with e as (
      insert into entries (event_id, athlete_id)
      select e.id, (select id from athletes where gender = 'F' order by id limit 1)
      from events e join competitions c on c.id = e.competition_id
      where e.slug = '${eventSlug}' and c.ends_on = current_date
      returning event_id, athlete_id
    )
    insert into results (event_id, athlete_id, rank) select event_id, athlete_id, 1 from e`);
}

/**
 * An official result for any event, so that its competition counts as one with a result: the
 * season of a competition shown is the latest with a result (#1225), and pre-production already
 * holds results of earlier seasons. Deleting the competition deletes the result.
 */
export function enterResult(eventSlug: string) {
  sql(`with e as (
      insert into entries (event_id, athlete_id)
      select e.id, (select id from athletes where gender = 'F' order by id limit 1)
      from events e where e.slug = '${eventSlug}'
      returning event_id, athlete_id
    )
    insert into results (event_id, athlete_id, rank) select event_id, athlete_id, 1 from e`);
}

/**
 * The last day of today's athletics season (SQL date): a competition there is still to come, yet
 * its points count in the season the profile and its card add up (#1225). A date a year ahead fell
 * into the next season, which the app never shows before it starts.
 */
export const LAST_DAY_OF_SEASON =
  "(select make_date(season_of(current_date), cutover_month, cutover_day) - 1 from season_settings)";

/**
 * A competition of its own on the last day of today's season, with one 100 m `${slug}-100m`
 * starting at noon. Returns its slug; delete it at the end with `deleteCompetition`.
 */
export function competitionEndingTheSeason(slug: string, name: string): string {
  sql(`with c as (
      insert into competitions (slug, name, starts_on, ends_on)
      values ('${slug}', '${name}', ${LAST_DAY_OF_SEASON}, ${LAST_DAY_OF_SEASON})
      returning id
    )
    insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
    select id, '${slug}-100m', '100 m', 'F', ${LAST_DAY_OF_SEASON} + time '12:00',
           ${LAST_DAY_OF_SEASON} + time '12:00'
    from c`);
  return slug;
}

export function deleteCompetition(slug: string) {
  sql(`delete from competitions where slug = '${slug}'`, { idempotent: true });
}

/**
 * The competition the app follows by default. Locally and in the CI of a PR, COMPETITION_SLUG pins
 * the Ultimate Championship; pre-production pins nothing and also holds the demo set (#694, #830),
 * so it is the next one by date, as `nextCompetition` reads it (start day, then id).
 */
export function defaultCompetitionSlug(): string {
  if (!onPreprod()) return "ultimate-championship-2026";
  return sql(
    `select slug from competitions where ends_on >= (now() at time zone 'utc')::date
     order by starts_on, id limit 1`,
  );
}
