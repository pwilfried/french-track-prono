-- pgTAP: the indexes and policies of the slow-query report (#1859, docs/performance.md). A later
-- migration that drops one of them, or puts a per-line auth.uid()/is_admin() back, fails here.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(6);

select has_index('public', 'admin_actions', 'admin_actions_at_idx', array['at'],
  'the admin log is read by date through an index');
select has_index('public', 'score_events', 'score_events_event_id_idx', array['event_id'],
  'the points of an event are found by an index the delete cascade can use');
select hasnt_index('public', 'score_events', 'score_events_event_prediction_idx',
  'the partial index by event is replaced by the full one');

-- The policy expressions as Postgres stores them: `( SELECT auth.uid() AS uid)` is evaluated once
-- per statement, a bare `auth.uid()` once per line.
create function pg_temp.policy(p_table regclass, p_name text) returns text language sql as $$
  select coalesce(pg_get_expr(polqual, polrelid), '') || ' ' || coalesce(pg_get_expr(polwithcheck, polrelid), '')
  from pg_policy where polrelid = p_table and polname = p_name
$$;

select ok(pg_temp.policy('admin_actions', 'admin_read') ~ '^\( SELECT is_admin\(\)',
  'admin_read evaluates is_admin() once per statement');
select ok(pg_temp.policy('score_events', 'read_all') ~ '\( SELECT auth\.uid\(\)'
          and pg_temp.policy('score_events', 'read_all') ~ '\( SELECT is_admin\(\)'
          and pg_temp.policy('score_events', 'read_all') !~ '[^T] (auth\.uid|is_admin)\(\)',
  'read_all on score_events evaluates auth.uid() and is_admin() once per statement');
select ok(pg_temp.policy('score_events', 'admin_write') !~ '(^|[^T] )is_admin\(\)',
  'admin_write on score_events evaluates is_admin() once per statement');

select * from finish();
rollback;
