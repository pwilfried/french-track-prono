-- pgTAP: the attacks of the v0.79.5 break check (#3394) on the undo of an import after a merge
-- (#3393). Each refusal has its control: the same call passes for the admin. Rolled back at the end.
begin;
select plan(21);

create function pg_temp.act_as(p_user text, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user,
    'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
create function pg_temp.id_of(p text) returns uuid language sql stable as $$
  select id from public.athletes where slug = 'casse3394-' || p
$$;
-- A birth date is not read through the API.
create function pg_temp.born(p text) returns date language sql stable security definer as $$
  select birth_date from public.athletes where slug = 'casse3394-' || p
$$;
create function pg_temp.merge(p_from text, p_into text) returns text language sql as $$
  select public.admin_merge_athlete(pg_temp.id_of(p_from), pg_temp.id_of(p_into))
$$;
create function pg_temp.new_athlete(p_index int, p text) returns jsonb language sql immutable as $$
  select jsonb_build_object('index', p_index, 'name', 'Nouveau ' || p, 'country', 'FRA',
                            'gender', 'M', 'slug', 'casse3394-' || p)
$$;
-- A program in the competition of that name: one final for each of these new athletes (two of one
-- final cannot be merged).
create function pg_temp.program(p text, p_new text[]) returns jsonb language sql as $$
  select public.admin_import_program('casse3394-' || p,
    (select jsonb_agg(jsonb_build_object(
       'slug', null, 'new_slug', 'casse3394-' || p || '-' || n, 'discipline', n || '00 m',
       'gender', 'M', 'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z',
       'move', false, 'remove', '[]'::jsonb,
       'entries', jsonb_build_array(jsonb_build_object('new', n - 1, 'marks', '[]'::jsonb))))
     from generate_subscripts(p_new, 1) n),
    (select jsonb_agg(pg_temp.new_athlete(n - 1, p_new[n])) from generate_subscripts(p_new, 1) n))
$$;
create function pg_temp.meeting(p text, p_new text[]) returns void language sql as $$
  select public.admin_import_race_meeting(null, 'Casse3394 ' || p, date '2025-06-01',
    'diamond_league', 'results',
    (select jsonb_agg(jsonb_build_object('new', n - 1, 'event', '100m Men'))
     from generate_subscripts(p_new, 1) n), '[]',
    (select jsonb_agg(pg_temp.new_athlete(n - 1, p_new[n])) from generate_subscripts(p_new, 1) n),
    '[]')
$$;
create function pg_temp.undo_meeting(p text) returns void language sql as $$
  select public.admin_undo_meeting_import(
    (select id from public.race_history_meetings where name = 'Casse3394 ' || p))
$$;
grant execute on function pg_temp.act_as(text, text), pg_temp.id_of(text), pg_temp.born(text),
  pg_temp.merge(text, text), pg_temp.new_athlete(int, text), pg_temp.program(text, text[]),
  pg_temp.meeting(text, text[]), pg_temp.undo_meeting(text) to authenticated, anon;

-- 1 plays, 9 is the admin.
insert into auth.users (id, email) values
  ('d3394000-0000-0000-0000-000000000001', 'casse3394-1@example.test'),
  ('d3394000-0000-0000-0000-000000000009', 'casse3394-9@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d3394000-0000-0000-0000-000000000001', 'Casse3394', now(), false),
  ('d3394000-0000-0000-0000-000000000009', 'Casseadmin3394', now(), true);
insert into competitions (slug, name, starts_on, ends_on, is_draft)
select 'casse3394-' || k, 'Casse Annuler ' || k, '2099-06-28', '2099-06-28', true
from unnest(array['p1', 'p2', 'p3']) k;
-- Known before the imports, with a birth date and nothing else.
insert into athletes (slug, name, country_code, gender, birth_date)
select 'casse3394-known' || k, 'Inventée ' || k, 'FRA', 'M', date '1999-01-01' + k
from generate_series(1, 4) k;

set local role authenticated;
select pg_temp.act_as('d3394000-0000-0000-0000-000000000009', 'aal2');

-- Who may undo, once someone known has been merged into an athlete of the import.
select pg_temp.program('p1', array['a1', 'a2', 'a3']);
select pg_temp.merge('known1', 'a1');
select pg_temp.act_as('d3394000-0000-0000-0000-000000000009', 'aal1');
select throws_ok($$select admin_undo_program_import('casse3394-p1')$$, '42501', null,
  'an admin without the second factor undoes no program');
select pg_temp.act_as('d3394000-0000-0000-0000-000000000001', 'aal2');
select throws_ok($$select admin_undo_program_import('casse3394-p1')$$, '42501', null,
  'nor does a player');
select throws_ok($$select private.holding_others('{}')$$, '42501', null,
  'a player asks nobody who was merged into whom');
select is((select count(*)::int from admin_actions), 0, 'nor reads the merges in the log');
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select admin_undo_program_import('casse3394-p1')$$, '42501', null,
  'nor does a visitor undo it');
set local role authenticated;
select pg_temp.act_as('d3394000-0000-0000-0000-000000000009', 'aal2');
select isnt((select count(*)::int from admin_actions), 0, 'the admin reads the log');

-- Someone known goes through an athlete of the import, out of it, and back in.
select pg_temp.merge('a2', 'known2');
select pg_temp.merge('known2', 'a3');
select lives_ok($$select admin_undo_program_import('casse3394-p1')$$, 'the admin undoes it');
select is(pg_temp.born('a1'), '1999-01-02'::date, 'the one who received someone known stays');
select is(pg_temp.born('a3'), '1999-01-03'::date,
  'so does the one who received someone known, themselves merged with an athlete of the import');
select is((select count(*)::int from events e join competitions c on c.id = e.competition_id
           where c.slug = 'casse3394-p1'), 0, 'the finals of the import go all the same');
select throws_ok($$select admin_undo_program_import('casse3394-p1')$$, 'P0002', null,
  'a second press undoes nothing more');
select is(pg_temp.born('a1'), '1999-01-02'::date, 'and the athlete is still there');

-- Two imports: someone known reaches an athlete of the second through one of the first.
select pg_temp.program('p2', array['b1', 'b2']);
select pg_temp.program('p3', array['c1', 'c2']);
select pg_temp.merge('known3', 'b1');
select pg_temp.merge('b1', 'c1');
select lives_ok($$select admin_undo_program_import('casse3394-p3')$$, 'the second program is undone');
select lives_ok($$select admin_undo_program_import('casse3394-p2')$$, 'then the first');
select is(pg_temp.born('c1'), '1999-01-04'::date, 'the person known before both stays');
select is((select count(*)::int from athletes where slug in ('casse3394-b2', 'casse3394-c2')), 0,
  'the athletes never touched go');

-- The import of a meeting: the merge of someone else changes nothing for it.
select pg_temp.meeting('one', array['m1', 'm2']);
select pg_temp.meeting('two', array['n1', 'n2']);
select pg_temp.merge('known4', 'm1');
select throws_ok($$select pg_temp.undo_meeting('one')$$, 'FT070', null,
  'the import of a meeting is not undone once someone known is in it');
select is((select count(*)::int from athletes where slug in ('casse3394-m1', 'casse3394-m2')), 2,
  'and none of its athletes goes');
select is(pg_temp.born('m1'), '1999-01-05'::date, 'the person known before stays');
select lives_ok($$select pg_temp.undo_meeting('two')$$, 'another meeting is undone as before');
select is((select count(*)::int from athletes where slug in ('casse3394-n1', 'casse3394-n2')), 0,
  'and its athletes go');

select * from finish();
rollback;
