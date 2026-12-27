import { onPreprod, sql } from "../src/infra/contract/database";

/**
 * The slugs of the athletes the tests make (#2400), as ci/preprod/cleanup-e2e.sql knows them:
 * « e2e-… », or « inventee-… » when the back-office makes the slug from a name that cannot hold a
 * digit (« Inventée … »).
 */
export const TEST_ATHLETE = "slug like 'e2e-%' or slug like 'inventee-%'";

/** Takes the record of the new athletes away. */
const STOP_RECORDING = `
  drop trigger if exists e2e_record_athlete on public.athletes;
  drop function if exists private.e2e_record_athlete();
  drop table if exists private.e2e_new_athletes;`;

/**
 * Notes the slug of every athlete made from now on, in SQL or from the back-office, even one its
 * test deletes: a test that fails halfway would leave it in pre-production.
 */
const START_RECORDING = `${STOP_RECORDING}
  create table private.e2e_new_athletes (slug text not null);
  create function private.e2e_record_athlete() returns trigger
  language plpgsql security definer set search_path = '' as $$
  begin
    insert into private.e2e_new_athletes (slug) values (new.slug);
    return null;
  end $$;
  revoke execute on function private.e2e_record_athlete() from public, anon, authenticated;
  create trigger e2e_record_athlete after insert on public.athletes
    for each row execute function private.e2e_record_athlete();`;

const UNKNOWN_ATHLETES = `
  select coalesce(string_agg(distinct slug, ', '), '') from private.e2e_new_athletes
  where not (${TEST_ATHLETE})`;

/** Global set-up, locally and in the CI of a PR: the pre-production schema is left alone. */
export default function recordNewAthletes(): void {
  if (!onPreprod()) sql(START_RECORDING, { keepCache: true });
}

/**
 * Called by the global teardown, locally and in the CI of a PR: throws if a test made an athlete
 * whose slug the clean-up of pre-production does not know (#2400).
 */
export function expectKnownAthletes(): void {
  if (onPreprod()) return;
  const unknown = sql(UNKNOWN_ATHLETES);
  sql(STOP_RECORDING, { keepCache: true });
  if (unknown !== "") {
    throw new Error(
      `athletes made by the tests that cleanup-e2e.sql would miss (start their slug with « e2e- »): ${unknown}`,
    );
  }
}
