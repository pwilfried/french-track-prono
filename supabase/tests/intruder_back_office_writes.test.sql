-- pgTAP: issue #2363 (v0.78 attack tests, « Intrus : prendre un compte ou entrer dans le
-- back-office »). Replays, at the lowest level (straight on the database, no screen), the first
-- attack of the list: open a back-office action by a direct call, first as a player, then as an
-- admin whose session never passed the second factor (aal1). Every admin-gated function of the
-- public schema is held to the rule, not a sample: the list comes from the code (pg_proc), so a
-- function added later is tried too (the acceptance criterion of #2363, and the map's #2363 row).
--
-- Why both identities: is_admin() is true only with the flag AND the claim aal = 'aal2' (#1296).
-- A player (aal2, no flag) and an admin who typed the e-mail code only (aal1, flag set) both make
-- is_admin() false, so both must be turned away with 42501 by the same early gate. admin_role
-- checks is_admin() itself and one write; here we sweep every admin-gated write and read.
--
-- The app layer (adminOnly) was replayed by hand, no test keeps it (#2363); this is the database's own refusal,
-- the last line when the API is called straight. Run with `supabase test db`; rolled back at the end.
begin;
select plan(4);

-- A player (no admin flag) and an admin (flag set). Their sessions are forged in the claims below.
insert into auth.users (id, email) values
  ('23630000-0000-0000-0000-000000000001', 'intruder-player@example.test'),
  ('23630000-0000-0000-0000-000000000002', 'intruder-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('23630000-0000-0000-0000-000000000001', 'Intrus Joueur', now(), false),
  ('23630000-0000-0000-0000-000000000002', 'Intrus Admin', now(), true);

-- Every admin-gated function of the public schema, reachable by an authenticated caller: the
-- admin_* ones (admin-only by convention) and the few that gate on is_admin() under another name.
-- The second set is named on purpose: a name that merely mentions is_admin() in an OR branch
-- (a player-facing function such as invite_manager_replacement) is not admin-only and is left out.
create view pg_temp.admin_functions as
select p.oid,
       p.oid::regprocedure::text as signature
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prokind = 'f'
  and has_function_privilege('authenticated', p.oid, 'execute')
  and (p.proname like 'admin\_%'
       or p.proname in ('set_results', 'set_event_scores', 'set_start_list', 'promote_to_next_round',
                        'create_athlete', 'create_discipline', 'set_discipline_tolerance',
                        'set_joker_active', 'athlete_race_counts'))
  -- Not those of an extension.
  and not exists (select 1 from pg_depend d
                  where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');

-- `select fn(null::type, …)`: the call with every argument null. The admin gate is the first
-- statement of each function, so it fires before any argument is read.
create function pg_temp.call_with_nulls(p_fn oid) returns text language sql stable as $$
  select format('select %I.%I(%s)', n.nspname, p.proname,
                coalesce((select string_agg(format('null::%s', format_type(t.type, null)), ', ' order by t.n)
                          from unnest(p.proargtypes::oid[]) with ordinality as t(type, n)), ''))
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.oid = p_fn
$$;

-- The error code raised when the call runs as the given user with the given aal level. 'none' when
-- nothing is raised. Writes, role and claims are rolled back either way.
create function pg_temp.error_code(p_user uuid, p_aal text, p_sql text) returns text
language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('role', 'authenticated', true);
  execute p_sql;
  raise exception 'no error' using errcode = 'FT999';
exception when others then
  return case when sqlstate = 'FT999' then 'none' else sqlstate end;
end $$;

-- A player in aal2: no admin flag, so is_admin() is false. Every admin-gated function refuses them.
select is_empty(
  $$select signature || ' → ' ||
           pg_temp.error_code('23630000-0000-0000-0000-000000000001', 'aal2', pg_temp.call_with_nulls(oid))
    from pg_temp.admin_functions
    where pg_temp.error_code('23630000-0000-0000-0000-000000000001', 'aal2',
                             pg_temp.call_with_nulls(oid)) <> '42501'$$,
  'every admin-gated function refuses a player who is not an admin (42501)');

-- The admin with the e-mail code only (aal1): the flag is set, but is_admin() needs aal2. A direct
-- call with this token opens nothing — the same refusal as a player, not a back office.
select is_empty(
  $$select signature || ' → ' ||
           pg_temp.error_code('23630000-0000-0000-0000-000000000002', 'aal1', pg_temp.call_with_nulls(oid))
    from pg_temp.admin_functions
    where pg_temp.error_code('23630000-0000-0000-0000-000000000002', 'aal1',
                             pg_temp.call_with_nulls(oid)) <> '42501'$$,
  'every admin-gated function refuses an admin whose session has not passed the second factor (42501)');

-- A token with no aal claim at all is treated as aal1, not aal2: the back office stays shut.
select is(
  (select pg_temp.error_code('23630000-0000-0000-0000-000000000002', null,
     'select set_event_scores(null::uuid, null::jsonb)')),
  '42501',
  'an admin token without an aal claim computes no points');

-- The list is not empty: the sweep above actually ran against real functions.
select cmp_ok(
  (select count(*)::int from pg_temp.admin_functions), '>', 100,
  'the sweep covers more than 100 admin-gated functions, from the code');

select * from finish();
rollback;
