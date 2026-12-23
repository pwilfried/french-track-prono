-- pgTAP: "Relier les n liens sûrs" (#2009): rights, the rule checked again, bounded batch,
-- double send, undo.
begin;
select plan(14);

insert into auth.users (id, email) values
  ('51f51f51-0000-0000-0000-000000000001', 'safe-admin@example.test'),
  ('51f51f51-0000-0000-0000-000000000002', 'safe-player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('51f51f51-0000-0000-0000-000000000001', 'Admin Sûr', now(), true),
  ('51f51f51-0000-0000-0000-000000000002', 'Joueur Sûr', now(), false);
insert into athletes (id, slug, name, country_code, gender, wikidata_status) values
  ('51f51f51-aaaa-0000-0000-000000000001', 'safe-sure-pgtap', 'Zoé Sûre', 'FRA', 'F', 'to_review'),
  ('51f51f51-aaaa-0000-0000-000000000002', 'safe-two-pgtap', 'Deux Candidats', 'FRA', 'F', 'to_review'),
  ('51f51f51-aaaa-0000-0000-000000000003', 'safe-country-pgtap', 'Autre Pays', 'FRA', 'F', 'to_review'),
  ('51f51f51-aaaa-0000-0000-000000000004', 'safe-name-pgtap', 'Nom Voisin', 'FRA', 'F', 'to_review');
insert into athlete_wikidata_candidates (athlete_id, wikidata_id, label, country_code) values
  ('51f51f51-aaaa-0000-0000-000000000001', 'Q910001', 'Zoe Sure', 'FRA'),
  ('51f51f51-aaaa-0000-0000-000000000002', 'Q910002', 'Deux Candidats', 'FRA'),
  ('51f51f51-aaaa-0000-0000-000000000002', 'Q910003', 'Deux Candidats', 'FRA'),
  ('51f51f51-aaaa-0000-0000-000000000003', 'Q910004', 'Autre Pays', 'GBR'),
  ('51f51f51-aaaa-0000-0000-000000000004', 'Q910005', 'Nom Different', 'FRA');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"51f51f51-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select * from admin_link_safe_wikidata('[]'::jsonb)$$, '42501', null, 'a player cannot link');
select throws_ok($$select admin_undo_safe_wikidata_links(gen_random_uuid())$$, '42501', null, 'a player cannot undo');

select set_config('request.jwt.claims',
  '{"sub":"51f51f51-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select * from admin_link_safe_wikidata('[]'::jsonb)$$, '42501', null, 'an admin without the second factor cannot link');

select set_config('request.jwt.claims',
  '{"sub":"51f51f51-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$select * from admin_link_safe_wikidata((
    select jsonb_agg(jsonb_build_object('athlete_id', gen_random_uuid(), 'wikidata_id', 'Q1'))
    from generate_series(1, 201)))$$,
  '54000', null, 'an oversized batch is refused');

-- Forged items: two candidates, another country, another name, a candidate that is not theirs.
select is((select applied from admin_link_safe_wikidata(jsonb_build_array(
  jsonb_build_object('athlete_id', '51f51f51-aaaa-0000-0000-000000000002', 'wikidata_id', 'Q910002'),
  jsonb_build_object('athlete_id', '51f51f51-aaaa-0000-0000-000000000003', 'wikidata_id', 'Q910004'),
  jsonb_build_object('athlete_id', '51f51f51-aaaa-0000-0000-000000000004', 'wikidata_id', 'Q910005'),
  jsonb_build_object('athlete_id', '51f51f51-aaaa-0000-0000-000000000001', 'wikidata_id', 'Q910005')))),
  0, 'a link that is not sure is not written');

create temp table lot as
  select * from admin_link_safe_wikidata(jsonb_build_array(
    jsonb_build_object('athlete_id', '51f51f51-aaaa-0000-0000-000000000001', 'wikidata_id', 'Q910001')));
grant select on lot to authenticated;
select is((select applied from lot), 1, 'the sure link is written');
select is((select wikidata_id from admin_athletes where id = '51f51f51-aaaa-0000-0000-000000000001'),
  'Q910001', 'the athlete holds the item');
select is((select wikidata_status from admin_athletes where id = '51f51f51-aaaa-0000-0000-000000000001'),
  'linked', 'and is linked');
select is((select count(*)::int from athlete_wikidata_candidates
  where athlete_id = '51f51f51-aaaa-0000-0000-000000000001'), 0, 'their candidates are gone');
select is((select count(*)::int from admin_athletes
  where id in ('51f51f51-aaaa-0000-0000-000000000002', '51f51f51-aaaa-0000-0000-000000000003',
               '51f51f51-aaaa-0000-0000-000000000004') and wikidata_status = 'to_review'),
  3, 'the others stay in the queue');
select is((select applied from admin_link_safe_wikidata(jsonb_build_array(
  jsonb_build_object('athlete_id', '51f51f51-aaaa-0000-0000-000000000001', 'wikidata_id', 'Q910001')))),
  0, 'a double send touches nobody');
select is(admin_undo_safe_wikidata_links((select batch from lot)), 1, 'Annuler unlinks the batch');
select is((select wikidata_status from admin_athletes where id = '51f51f51-aaaa-0000-0000-000000000001'),
  'unknown', 'the athlete is searched again');
select is(admin_undo_safe_wikidata_links((select batch from lot)), 0, 'and only once');

select * from finish();
rollback;
