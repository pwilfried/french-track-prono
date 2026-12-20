-- pgTAP: the data quality counters, the duplicate review and "not a duplicate" (#1318). Admin only.
begin;
select plan(9);

insert into auth.users (id, email) values
  ('c1c1c1c1-0000-0000-0000-000000000001', 'quality-admin@example.test'),
  ('c1c1c1c1-0000-0000-0000-000000000002', 'quality-player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c1c1c1c1-0000-0000-0000-000000000001', 'Admin Qualité', now(), true),
  ('c1c1c1c1-0000-0000-0000-000000000002', 'Joueur Qualité', now(), false);
insert into athletes (id, slug, name, country_code, gender) values
  ('c1c1c1c1-aaaa-0000-0000-000000000001', 'quality-a-pgtap', 'Zoé Qualité-Test', 'FRA', 'F'),
  ('c1c1c1c1-aaaa-0000-0000-000000000002', 'quality-b-pgtap', 'Zoe Qualite Test', 'FRA', 'F');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c1c1c1c1-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select * from admin_athlete_quality_counts()$$, '42501', null, 'a player cannot read the counters');
select throws_ok($$select * from admin_athletes_by_quality('no_price', 10)$$, '42501', null, 'a player cannot list a counter');
select throws_ok($$select * from admin_next_athlete_duplicate()$$, '42501', null, 'a player cannot read duplicates');
select throws_ok($$select admin_mark_not_duplicate('c1c1c1c1-aaaa-0000-0000-000000000001', 'c1c1c1c1-aaaa-0000-0000-000000000002')$$,
  '42501', null, 'a player cannot mark a pair');

select set_config('request.jwt.claims',
  '{"sub":"c1c1c1c1-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select ok((select duplicates from admin_athlete_quality_counts()) >= 1, 'the accent-only pair is counted');
select is((select count(*)::int from admin_athletes_by_quality('duplicates', 50)
  where athlete_id in ('c1c1c1c1-aaaa-0000-0000-000000000001', 'c1c1c1c1-aaaa-0000-0000-000000000002')), 2,
  'both athletes of the pair are behind the duplicates counter');

select admin_mark_not_duplicate('c1c1c1c1-aaaa-0000-0000-000000000002', 'c1c1c1c1-aaaa-0000-0000-000000000001');
select is((select count(*)::int from admin_athletes_by_quality('duplicates', 50)
  where athlete_id in ('c1c1c1c1-aaaa-0000-0000-000000000001', 'c1c1c1c1-aaaa-0000-0000-000000000002')), 0,
  '"not a duplicate" is remembered');
select admin_unmark_not_duplicate('c1c1c1c1-aaaa-0000-0000-000000000001', 'c1c1c1c1-aaaa-0000-0000-000000000002');
select is((select count(*)::int from admin_athletes_by_quality('duplicates', 50)
  where athlete_id in ('c1c1c1c1-aaaa-0000-0000-000000000001', 'c1c1c1c1-aaaa-0000-0000-000000000002')), 2,
  'undoing brings the pair back');
select throws_ok($$select * from admin_athletes_by_quality('nope', 10)$$, '22023', null, 'an unknown filter is refused');

select * from finish();
rollback;
