-- pgTAP (#1352): the sheet of a discipline (texts, records) is read by everyone and written by an
-- admin of the app only, through its two functions, with bounded plain texts. Rolled back at the end.
begin;
select plan(18);

insert into auth.users (id, email) values
  ('1352aaaa-0000-0000-0000-000000000001', 'sheet-player@example.test'),
  ('1352aaaa-0000-0000-0000-000000000002', 'sheet-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('1352aaaa-0000-0000-0000-000000000001', 'Fiche Joueur', now()),
  ('1352aaaa-0000-0000-0000-000000000002', 'Fiche Admin', now());
update profiles set is_admin = true where id = '1352aaaa-0000-0000-0000-000000000002';

select ok((select description is not null and tip is not null from disciplines where name = '100 m'),
  'the 100 m comes with a first draft of its texts');
select is((select count(*)::int from disciplines
  where name in ('50 m', '60 m', '100 m', '150 m', '200 m', '300 m', '400 m', '60 m haies',
    '100 m haies', '110 m haies', '400 m haies', '800 m', '1000 m', '1500 m', 'Mile', '2000 m',
    '3000 m', '3000 m steeple', '5000 m', '10 000 m', 'Marathon', 'Relais 4x100 m',
    'Relais 4x400 m', 'Relais mixte 4x100 m', 'Relais mixte 4x400 m', 'Saut en longueur',
    'Triple saut', 'Saut en hauteur', 'Saut à la perche', 'Lancer du poids', 'Lancer du disque',
    'Lancer du marteau', 'Javelot', 'Heptathlon', 'Décathlon', 'Pentathlon')
    and description is not null and tip is not null), 36,
  'the 36 disciplines of the base have a description and a tip');

-- A visitor reads, never writes.
set local role anon;
select lives_ok($$select description, tip from disciplines$$, 'a visitor reads the texts');
select lives_ok($$select * from discipline_records$$, 'a visitor reads the records');
select throws_ok($$insert into discipline_records (discipline, gender, scope, mark, holder, year)
  values ('100 m', 'F', 'world', 9, 'Personne', 2026)$$, '42501', null,
  'a visitor cannot write a record');
select throws_ok($$select admin_set_discipline_sheet('100 m', 'x', 'y')$$, '42501', null,
  'a visitor cannot call the function that writes the texts');
reset role;

-- A player neither, directly or through the functions.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"1352aaaa-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$update disciplines set tip = 'piraté' where name = '100 m'$$, '42501', null,
  'a player cannot change a text in the table');
select throws_ok($$select admin_set_discipline_sheet('100 m', 'piraté', null)$$, '42501', null,
  'a player cannot change the texts');
select throws_ok($$select admin_set_discipline_record('100 m', 'F', 'world', 9, 'Personne', 2026)$$,
  '42501', null, 'a player cannot change a record');

-- An admin writes, within the bounds.
select set_config('request.jwt.claims',
  '{"sub":"1352aaaa-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_set_discipline_sheet('100 m', '  Une   ligne droite.  ', '')$$,
  'an admin writes the texts');
select is((select (description, tip)::text from disciplines where name = '100 m'),
  '("Une ligne droite.",)', 'the spaces are tidied and an empty tip is cleared');
select throws_ok($$select admin_set_discipline_sheet('100 m', repeat('a', 401), null)$$, '22023',
  null, 'a description over 400 characters is refused');
select throws_ok($$select admin_set_discipline_sheet('Course en sac', 'x', null)$$, 'FT003', null,
  'an unknown discipline is refused');
select lives_ok(
  $$select admin_set_discipline_record('100 m', 'F', 'world', 10.49, 'Une Recordwoman (USA)', 1988)$$,
  'an admin sets a world record');
select is((select (mark, year, updated_on = current_date)::text from discipline_records
  where discipline = '100 m' and gender = 'F' and scope = 'world'),
  '(10.49,1988,t)', 'the record is stored, dated today');
select throws_ok($$select admin_set_discipline_record('100 m', 'F', 'france', 10.73, ' ', 1998)$$,
  '22023', null, 'a record without a holder is refused');
select lives_ok($$select admin_set_discipline_record('100 m', 'F', 'world', null, null, null)$$,
  'an admin removes a record');
select is((select count(*)::int from discipline_records where discipline = '100 m' and gender = 'F'),
  0, 'a record without a mark is removed');

select * from finish();
rollback;
