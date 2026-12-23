-- #1961: the RLS policies the Supabase advisors flag with auth_rls_initplan (about 40, pre-production
-- measurement of 19 Dec. 2026, run 50539180202). A bare auth.uid(), auth.jwt() or is_admin() in a
-- policy runs once per line; inside a sub-select, `(select auth.uid())`, Postgres evaluates it once
-- per statement (an InitPlan). #1859 (20261219150000_slow_query_indexes.sql) did it for
-- score_events and admin_actions only: 158 ms → 55 ms on the RLS filter of 12 224 points.
--
-- Same rules: these functions are stable and take no argument, so their value is the same for every
-- line of a statement. Each policy is rewritten from its current expression (as
-- 20261214130000_private_is_blocked.sql does for functions), so nothing else changes: the calls
-- already in a sub-select are first unwrapped, then every call is wrapped once. Only USING and
-- WITH CHECK change; the command, the roles and the name of each policy stay.
-- supabase/tests/rls_initplan.test.sql fails on any per-line call left or added later.
do $$
declare
  r record;
  v_qual text;
  v_check text;
  v_sql text;
begin
  for r in
    select n.nspname, c.relname, p.polname,
           pg_get_expr(p.polqual, p.polrelid) as qual,
           pg_get_expr(p.polwithcheck, p.polrelid) as with_check
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'private')
  loop
    v_qual := regexp_replace(
      regexp_replace(r.qual,
        '\( SELECT ((auth\.(uid|jwt)|(public\.)?is_admin)\(\)) AS [a-z_]+\)', '\1', 'g'),
      '(^|[^.[:alnum:]_])((auth\.(uid|jwt)|(public\.)?is_admin)\(\))', '\1(select \2)', 'g');
    v_check := regexp_replace(
      regexp_replace(r.with_check,
        '\( SELECT ((auth\.(uid|jwt)|(public\.)?is_admin)\(\)) AS [a-z_]+\)', '\1', 'g'),
      '(^|[^.[:alnum:]_])((auth\.(uid|jwt)|(public\.)?is_admin)\(\))', '\1(select \2)', 'g');

    if v_qual is distinct from r.qual or v_check is distinct from r.with_check then
      v_sql := format('alter policy %I on %I.%I', r.polname, r.nspname, r.relname);
      if v_qual is not null then
        v_sql := v_sql || format(' using (%s)', v_qual);
      end if;
      if v_check is not null then
        v_sql := v_sql || format(' with check (%s)', v_check);
      end if;
      execute v_sql;
    end if;
  end loop;
end $$;
