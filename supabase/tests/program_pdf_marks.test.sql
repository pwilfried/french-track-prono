-- pgTAP (#2921): the PB and SB of a start list PDF go to the file of its athletes, never over a
-- better mark, and « Tout annuler » gives the files back.
begin;
select plan(20);

insert into auth.users (id, email) values
  ('d2921000-0000-0000-0000-000000000001', 'player@example.test'),
  ('d2921000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2921000-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d2921000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd2921000-0000-0000-0000-000000000002';
insert into competitions (slug, name, starts_on, ends_on, is_draft)
values ('marks-meet-2099', 'Meeting marques', '2099-06-28', '2099-06-28', true);
insert into athletes (slug, name, country_code, gender)
values ('connu-marques', 'Connu Marques', 'FRA', 'M');
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, verified, source)
select id, '100 m', k.kind, k.mark, k.value, k.day, true, 'admin'
from athletes, (values ('pr', '10.20', 10.20, null::date), ('sb', '10.60', 10.60, null)) k (kind, mark, value, day)
where slug = 'connu-marques';

-- One final of 100 m: a known athlete and a new one, each with these marks.
create function pg_temp.import(p_known jsonb, p_new jsonb default '[]') returns jsonb
language sql as $$
  select admin_import_program('marks-meet-2099',
    jsonb_build_array(jsonb_build_object(
      'slug', null, 'new_slug', 'marks-meet-2099-m-100-m', 'discipline', '100 m', 'gender', 'M',
      'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z',
      'move', false, 'remove', '[]'::jsonb,
      'entries', jsonb_build_array(
        jsonb_build_object('athlete_id', (select id from athletes where slug = 'connu-marques'),
                           'marks', p_known),
        jsonb_build_object('new', 0, 'marks', p_new)))),
    jsonb_build_array(jsonb_build_object('index', 0, 'name', 'Nouvelle Marque', 'country', 'FRA',
                                         'slug', 'nouvelle-marque', 'gender', 'M', 'team', false)))
$$;
grant execute on function pg_temp.import(jsonb, jsonb) to authenticated;
create function pg_temp.marks(p_slug text) returns text[] language sql stable as $$
  select array_agg(r.kind || ' ' || r.mark || ' ' || r.source order by r.kind)
  from athlete_records r join athletes a on a.id = r.athlete_id where a.slug = p_slug
$$;
grant execute on function pg_temp.marks(text) to authenticated;

select ok(not has_function_privilege('authenticated',
  'private.save_start_list_mark(uuid, text, jsonb)', 'execute'),
  'nobody writes a mark of a start list directly');
select ok(not has_function_privilege('anon',
  'private.save_start_list_mark(uuid, text, jsonb)', 'execute'),
  'a visitor does not either');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2921000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select pg_temp.import('[{"kind":"sb","mark":"10.40"}]')$$, '42501', null,
  'a player cannot write a mark through an import');

select set_config('request.jwt.claims',
  '{"sub":"d2921000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select pg_temp.import('[{"kind":"wr","mark":"10.40"}]')$$, '22023', null,
  'a world record is refused');
select throws_ok($$select pg_temp.import('[{"kind":"sb","mark":"vite"}]')$$, '22023', null,
  'a mark that cannot be read is refused');
select throws_ok($$select pg_temp.import('[{"kind":"sb","mark":"2.10"}]')$$, '22023', null,
  'a mark out of the plausible ones is refused');
select throws_ok($$select pg_temp.import('{"kind":"sb","mark":"10.40"}')$$, '22023', null,
  'marks that are not a list are refused');
select is(pg_temp.marks('connu-marques'), array['pr 10.20 admin', 'sb 10.60 admin'],
  'a refused import leaves the file as it was');

select lives_ok($$select pg_temp.import(
  '[{"kind":"pr","mark":"10.30"},{"kind":"sb","mark":"10.40"}]',
  '[{"kind":"pr","mark":"10.50"},{"kind":"sb","mark":"10.70"}]')$$,
  'an admin imports a program with marks');
select is(pg_temp.marks('nouvelle-marque'), array['pr 10.50 start_list', 'sb 10.70 start_list'],
  'the athlete created has the PB and SB of the PDF');
select is(pg_temp.marks('connu-marques'), array['pr 10.20 admin', 'sb 10.40 start_list'],
  'a better SB replaces the one on file, a PB that is not better never does');
select is((select verified from athlete_records r join athletes a on a.id = r.athlete_id
           where a.slug = 'connu-marques' and r.kind = 'sb'), true,
  'a mark the admin protects stays protected');
select lives_ok($$select admin_undo_program_import('marks-meet-2099')$$, 'an admin undoes it all');
select is((select count(*)::int from athletes where slug = 'nouvelle-marque'), 0,
  'the athlete created goes, marks included');
select is(pg_temp.marks('connu-marques'), array['pr 10.20 admin', 'sb 10.60 admin'],
  'the file of the known athlete has its own marks again');

-- An SB of a past year is no longer one.
reset role;
update athlete_records set record_date = '2020-06-01'
where kind = 'sb' and athlete_id = (select id from athletes where slug = 'connu-marques');
set local role authenticated;
select lives_ok($$select pg_temp.import('[{"kind":"sb","mark":"10.90"}]',
  '[{"kind":"pr","mark":"10.50"}]')$$, 'an admin imports the program again');
select is(pg_temp.marks('connu-marques'), array['pr 10.20 admin', 'sb 10.90 start_list'],
  'an SB of a past year is replaced, even by a slower one');

-- Corrected by hand since: the undo does not touch it.
select lives_ok($$select admin_set_athlete_record(
  (select id from athletes where slug = 'connu-marques'), '100 m', 'sb', '10.85', 10.85, null)$$,
  'an admin corrects the SB by hand');
select lives_ok($$select admin_undo_program_import('marks-meet-2099')$$,
  'an admin undoes the second import');
select is(pg_temp.marks('connu-marques'), array['pr 10.20 admin', 'sb 10.85 admin'],
  'the mark corrected since stays');

select * from finish();
rollback;
