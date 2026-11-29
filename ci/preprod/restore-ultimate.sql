-- Puts the Ultimate Championship back as it really was after an e2e run against pre-production
-- (#1218). Before the run, supabase/dev/open_events.sql moved its schedule to « now » and took its
-- official results away; the tests then entered results and results sheets on some events.
-- This script only takes away what the run left on the competition's events: results sheets,
-- results and the points drawn from them (outside a run the competition is over and every event
-- locked, so no real prediction can have earned them). supabase/seed.sql, loaded right after it
-- (e2e/teardown.ts), writes the real dates, statuses and official results back: the data stays in
-- the seed alone. Predictions are not touched: those of the test accounts went with them
-- (ci/preprod/cleanup-e2e.sql), the demo players' stay. Idempotent: a second run (script then
-- seed) gives the same state (src/infra/preprod-restore-ultimate.test.ts).
begin;

delete from event_performances
where event_id in (
  select id from events
  where competition_id = (select id from competitions where slug = 'ultimate-championship-2026')
);

delete from results
where event_id in (
  select id from events
  where competition_id = (select id from competitions where slug = 'ultimate-championship-2026')
);

delete from score_events
where source = 'prediction'
  and event_id in (
    select id from events
    where competition_id = (select id from competitions where slug = 'ultimate-championship-2026')
  );

commit;
