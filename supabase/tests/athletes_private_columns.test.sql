-- pgTAP (#1915): the columns of the athletes table reserved to the admin (birth date, Wikidata and
-- World Athletics state, Manager condition) never leave the database for a visitor or a player;
-- the public pages still read the athletes; the admin reads every column through admin_athletes;
-- the race counts with the admin's correction are for the admin only (#1926). Rolled back.
begin;
select plan(25);

insert into auth.users (id, email) values
  ('f1915000-0000-0000-0000-000000000001', 'admin@example.test'),
  ('f1915000-0000-0000-0000-000000000002', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('f1915000-0000-0000-0000-000000000001', 'Admin', now()),
  ('f1915000-0000-0000-0000-000000000002', 'Joueuse', now());
update profiles set is_admin = true where id = 'f1915000-0000-0000-0000-000000000001';
insert into athletes (id, slug, name, country_code, gender, manager_price, birth_date, manager_condition)
values ('f1915000-0000-0000-0000-0000000000a1', 'fictprive-una', 'Fictprive Una', 'FRA', 'F', 30,
        date '1995-01-01', 'doubtful');
insert into athlete_disciplines (athlete_id, discipline, is_primary) values
  ('f1915000-0000-0000-0000-0000000000a1', '100 m', true);

-- The columns anyone reads: every other column of athletes, today or added later, stays hidden.
create temp table public_columns (name text);
insert into public_columns values ('id'), ('slug'), ('name'), ('country_code'), ('gender'), ('kind'),
  ('photo_url'), ('manager_price'), ('wikipedia_url');

select is(
  (select count(*)::int from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = 'athletes'
     and c.column_name not in (select name from public_columns)
     and (has_column_privilege('anon', 'public.athletes', c.column_name, 'select')
          or has_column_privilege('authenticated', 'public.athletes', c.column_name, 'select'))),
  0, 'no column outside the public ones is readable by a visitor or a player');
select is(
  (select count(*)::int from public_columns p
   where not has_column_privilege('anon', 'public.athletes', p.name, 'select')),
  0, 'a visitor reads every public column');

-- A visitor.
set local role anon;
select throws_ok($$select name, birth_date from athletes$$,
  '42501', null, 'a visitor cannot read the birth date');
select throws_ok($$select * from athletes$$,
  '42501', null, 'a visitor cannot read every column at once');
select throws_ok($$select wikidata_status from athletes$$,
  '42501', null, 'a visitor cannot read the Wikidata state');
select throws_ok($$select world_athletics_status from athletes$$,
  '42501', null, 'a visitor cannot read the World Athletics state');
select throws_ok($$select manager_condition from athletes$$,
  '42501', null, 'a visitor cannot read the condition');
select throws_ok($$select id from athletes where birth_date < date '2000-01-01'$$,
  '42501', null, 'a visitor cannot filter on the birth date either');
select throws_ok($$select * from admin_athletes$$,
  '42501', null, 'a visitor cannot read the admin view');
select is(
  (select name from athletes where slug = 'fictprive-una'),
  'Fictprive Una', 'a visitor still reads the athlete page columns');
select is(
  (select manager_price from athletes where slug = 'fictprive-una'),
  30, 'a visitor still reads the Manager price');
select results_eq(
  $$select name from athlete_list('fictprive', null, null, null, null, false, null, 'name', 20, 0)$$,
  $$values ('Fictprive Una'::text)$$,
  'a visitor still reads the Athletes list');
select is(
  (select count(*)::int from athletes a join athlete_disciplines d on d.athlete_id = a.id
   where a.slug = 'fictprive-una'),
  1, 'a visitor still reads the disciplines of an athlete');

-- A player.
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"f1915000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select name, birth_date from athletes$$,
  '42501', null, 'a player cannot read the birth date');
select throws_ok($$select wikidata_id from athletes$$,
  '42501', null, 'a player cannot read the Wikidata item');
select throws_ok($$select world_athletics_id from athletes$$,
  '42501', null, 'a player cannot read the World Athletics page');
select throws_ok($$select manager_condition from athletes$$,
  '42501', null, 'a player cannot read the condition');
select is((select count(*)::int from admin_athletes), 0, 'a player reads nothing in the admin view');
select throws_ok($$select * from athlete_race_counts('f1915000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'a player cannot read the race counts with the corrections');
select is(
  (select name from athletes where id = 'f1915000-0000-0000-0000-0000000000a1'),
  'Fictprive Una', 'a player still reads the public columns');
select throws_ok($$insert into admin_athletes (slug, name, country_code, gender)
  values ('fictprive-new', 'Fictprive New', 'FRA', 'F')$$,
  '42501', null, 'a player cannot write through the admin view');

-- The admin.
select set_config('request.jwt.claims',
  '{"sub":"f1915000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is(
  (select birth_date from admin_athletes where id = 'f1915000-0000-0000-0000-0000000000a1'),
  date '1995-01-01', 'the admin reads the birth date through the admin view');
select is(
  (select manager_condition || '/' || wikidata_status || '/' || world_athletics_status
   from admin_athletes where id = 'f1915000-0000-0000-0000-0000000000a1'),
  'doubtful/unknown/unknown', 'the admin reads the condition and the states');
select lives_ok($$select * from athlete_race_counts('f1915000-0000-0000-0000-0000000000a1')$$,
  'the admin reads the race counts');
select throws_ok($$select birth_date from athletes$$,
  '42501', null, 'even the admin goes through the admin view for the hidden columns');

select * from finish();
rollback;
