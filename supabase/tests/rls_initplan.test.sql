-- pgTAP: no RLS policy evaluates auth.uid(), auth.jwt() or is_admin() once per line (#1961, Supabase
-- advisor auth_rls_initplan, docs/performance.md « Index et requêtes »). Postgres stores
-- `(select auth.uid())` as `( SELECT auth.uid() AS uid)`, evaluated once per statement; a later
-- migration that writes a bare `auth.uid()` in a policy fails here.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(3);

-- Each policy of the app's schemas, its expressions with the once-per-statement calls removed.
create temporary view policy_calls as
  select n.nspname || '.' || c.relname || ' ' || p.polname as policy,
         regexp_replace(
           coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ' '
             || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''),
           '\( SELECT (auth\.(uid|jwt)|(public\.)?is_admin)\(\) AS [a-z_]+\)', '', 'g') as rest
  from pg_policy p
  join pg_class c on c.oid = p.polrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private');

select ok((select count(*) from policy_calls) > 40, 'the policies of the app are read');

select is(
  array(select policy from policy_calls where rest ~ '(auth\.(uid|jwt)|is_admin)\(\)' order by 1),
  '{}'::text[],
  'no policy calls auth.uid(), auth.jwt() or is_admin() once per line');

-- The rules themselves are unchanged: the call moves into a sub-select, the comparison stays.
select ok(
  (select pg_get_expr(polqual, polrelid) from pg_policy
   where polrelid = 'score_events'::regclass and polname = 'read_all')
    ~ 'user_id = \( SELECT auth\.uid\(\) AS uid\)',
  'read_all on score_events still compares the line with the player');

select * from finish();
rollback;
