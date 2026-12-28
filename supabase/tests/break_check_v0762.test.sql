-- pgTAP: the refusals of a program with relays, replayed for the v0.76.2 break check (#2936). The
-- cause the database gives is the one `planDuplicate` must name (#2934): the same cases are in
-- src/domain/program-plan.test.ts. Rolled back at the end.
begin;
select plan(10);

insert into auth.users (id, email) values ('29360000-0000-0000-0000-000000000001', 'v0762@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
values ('29360000-0000-0000-0000-000000000001', 'Attaque Relais', now(), true);
insert into competitions (id, slug, name, starts_on, ends_on, is_draft)
values ('29360000-cccc-0000-0000-000000000001', 'v0762-attack', 'Attaque Relais', '2099-06-28', '2099-06-28', true);
-- The men's relay exists already. QZA has its men's team, QZB only its mixed one, QZC none; an
-- athlete has the name of the country QZD.
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
values ('29360000-cccc-0000-0000-000000000001', 'v0762-attack-m', 'Relais 4x100 m', 'M', 'final',
        '2099-06-28T18:00:00Z', '2099-06-28T17:55:00Z');
insert into athletes (slug, name, country_code, gender, kind) values
  ('v0762-qza', 'Pays Attaque Un', 'QZA', 'M', 'team'),
  ('v0762-qzb', 'Pays Attaque Deux', 'QZB', 'X', 'team'),
  ('v0762-qzd', 'Pays Attaque Quatre', 'FRA', 'F', 'athlete');

-- One relay per letter of p_genders, each with the new team of its rank.
create function pg_temp.relays(p_genders text) returns jsonb language sql immutable as $$
  select jsonb_agg(jsonb_build_object(
    'slug', null, 'new_slug', 'v0762-attack-new-' || i, 'discipline', 'Relais 4x100 m', 'gender', g,
    'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z', 'move', false,
    'remove', '[]'::jsonb, 'entries', jsonb_build_array(jsonb_build_object('new', i))) order by i)
  from unnest(string_to_array(p_genders, null)) with ordinality t(g, i)
$$;
create function pg_temp.teams(p_genders text, p_name text, p_country text) returns jsonb
language sql immutable as $$
  select jsonb_agg(jsonb_build_object('index', i, 'name', p_name, 'country', p_country,
    'slug', 'v0762-equipe', 'gender', g, 'team', true) order by i)
  from unnest(string_to_array(p_genders, null)) with ordinality t(g, i)
$$;
grant execute on function pg_temp.relays(text), pg_temp.teams(text, text, text) to authenticated;

select set_config('request.jwt.claims',
  '{"sub":"29360000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;

select throws_ok($$select admin_import_program('v0762-attack', pg_temp.relays('M'),
    pg_temp.teams('M', 'Pays Attaque Deux', 'QZB'))$$, '23505', 'the final already exists',
  'the final is the cause when the country only has its mixed team');
select throws_ok($$select admin_import_program('v0762-attack', pg_temp.relays('MF'),
    pg_temp.teams('MF', 'Pays Attaque Trois', 'QZC'))$$, '23505', 'the final already exists',
  'and when the program creates the men''s and the women''s team');
select throws_ok($$select admin_import_program('v0762-attack', pg_temp.relays('FM'),
    pg_temp.teams('FM', 'Pays Attaque Trois', 'QZC'))$$, '23505', 'the final already exists',
  'and when the relay that exists comes last');
select throws_ok($$select admin_import_program('v0762-attack', pg_temp.relays('M'),
    pg_temp.teams('M', 'Pays Attaque Un', 'QZA'))$$, '23505', 'athlete already in the catalogue',
  'the team comes first when the team and the final both exist');
select throws_ok($$select admin_import_program('v0762-attack', pg_temp.relays('FX'),
    pg_temp.teams('FX', 'Pays Attaque Deux', 'QZB'))$$, '23505', 'athlete already in the catalogue',
  'a mixed team that exists is refused behind a women''s team that does not');
select throws_ok($$select admin_import_program('v0762-attack', pg_temp.relays('F'),
    pg_temp.teams('F', 'Pays Attaque Quatre', 'QZD'))$$, '23505', 'athlete already in the catalogue',
  'a team with the name of an athlete is refused as such');
select throws_ok($$select admin_import_program('v0762-attack', pg_temp.relays('FF'),
    pg_temp.teams('F', 'Pays Attaque Trois', 'QZC')
      || jsonb_set(pg_temp.teams('F', 'Pays Attaque Trois', 'QZC'), '{0,index}', '2'))$$,
  '23505', 'athlete already in the catalogue', 'the same team twice in one program is refused');
reset role;
select is((select count(*)::int from athletes where country_code in ('QZA', 'QZB', 'QZC', 'QZD')), 2,
  'no refused program leaves a team behind');
select is((select count(*)::int from events where slug like 'v0762-attack%'), 1,
  'nor a final');

set local role authenticated;
select lives_ok($$select admin_import_program('v0762-attack', pg_temp.relays('F'),
    pg_temp.teams('F', 'Pays Attaque Un', 'QZA'))$$,
  'and the women''s team of a country with a men''s team goes through');

select * from finish();
rollback;
