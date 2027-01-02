-- pgTAP (#2919): the men's, women's and mixed relay teams of a country share its name; two teams
-- of the same country and sex, or two athletes of the same name and sex, are still refused (#2945:
-- a man and a woman of the same name are two athletes).
begin;
select plan(19);

insert into auth.users (id, email) values
  ('d2919000-0000-0000-0000-000000000001', 'player@example.test'),
  ('d2919000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2919000-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d2919000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd2919000-0000-0000-0000-000000000002';
insert into competitions (slug, name, starts_on, ends_on, is_draft)
values ('relay-meet-2099', 'Meeting Relais', '2099-06-28', '2099-06-28', true),
       ('relay-meet-2100', 'Meeting Relais bis', '2100-06-28', '2100-06-28', true);
-- One invented country has its mixed team in the catalogue, the other has none.
insert into athletes (slug, name, country_code, gender, kind)
values ('team-qqa', 'Pays Inventé', 'QQA', 'X', 'team');
insert into athletes (slug, name, country_code, gender)
values ('homonyme-inventee', 'Homonyme Inventée', 'FRA', 'F');

-- A men's and a women's 4x100 m, with the new team p_athletes[0] in one and [1] in the other.
create function pg_temp.relays() returns jsonb language sql immutable as $$
  select jsonb_agg(jsonb_build_object(
    'slug', null, 'new_slug', 'relay-meet-' || lower(g) || '-4x100', 'discipline', 'Relais 4x100 m',
    'gender', g, 'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z',
    'move', false, 'remove', '[]'::jsonb,
    'entries', jsonb_build_array(jsonb_build_object('new', i))))
  from (values ('M', 0), ('F', 1)) t(g, i)
$$;
create function pg_temp.teams(p_name text, p_country text, p_second text default 'F') returns jsonb
language sql immutable as $$
  select jsonb_agg(jsonb_build_object('index', i, 'name', p_name, 'country', p_country,
                                      'slug', 'pays-invente', 'gender', g, 'team', true))
  from (values ('M', 0), (p_second, 1)) t(g, i)
$$;
create function pg_temp.one(p_name text, p_country text, p_gender text, p_team boolean) returns jsonb
language sql immutable as $$
  select jsonb_build_array(jsonb_build_object('index', 0, 'name', p_name, 'country', p_country,
                                              'slug', 'un-invente', 'gender', p_gender, 'team', p_team))
$$;
grant execute on function pg_temp.relays() to authenticated;
grant execute on function pg_temp.teams(text, text, text) to authenticated;
grant execute on function pg_temp.one(text, text, text, boolean) to authenticated;

set local role authenticated;
select ok(not has_function_privilege('anon', 'admin_create_athletes(jsonb, text)', 'execute'),
  'a visitor cannot create athletes');
select ok(not has_function_privilege('anon', 'admin_import_program(text, jsonb, jsonb)', 'execute'),
  'a visitor cannot import a program');
select set_config('request.jwt.claims',
  '{"sub":"d2919000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_create_athletes(pg_temp.one('Pays Inventé', 'QQA', 'M', true))$$,
  '42501', null, 'a player cannot create a team');

select set_config('request.jwt.claims',
  '{"sub":"d2919000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

select lives_ok($$select admin_import_program('relay-meet-2099', pg_temp.relays(),
    pg_temp.teams('Pays Inventé', 'QQA'))$$,
  'a program with both relays is created when the catalogue has the mixed team of the country');
select is((select array_agg(gender || ':' || kind order by gender) from athletes
           where country_code = 'QQA'),
  array['F:team', 'M:team', 'X:team'], 'the country has its men''s, women''s and mixed teams');
select is((select array_agg(e.gender || ':' || a.gender order by e.gender) from entries en
           join events e on e.id = en.event_id join athletes a on a.id = en.athlete_id
           join competitions c on c.id = e.competition_id where c.slug = 'relay-meet-2099'),
  array['F:F', 'M:M'], 'each team is entered in the relay of its sex');
select lives_ok($$select admin_import_program('relay-meet-2100', pg_temp.relays(),
    pg_temp.teams('Autre Pays Inventé', 'QQB'))$$,
  'a program with both relays is created when the country is not in the catalogue');

select throws_ok($$select admin_create_athletes(pg_temp.one('Pays Inventé', 'QQA', 'M', true))$$,
  '23505', null, 'a second team of the same country and sex is refused');
select throws_ok($$select admin_create_athletes(pg_temp.one('Invented Country', 'QQA', 'M', true))$$,
  '23505', null, 'a second team of the same country and sex is refused under another name');
select throws_ok($$select admin_create_athletes(pg_temp.one('PAYS invente', 'QQC', 'M', true))$$,
  '23505', null, 'a second team of the same name and sex is refused under another country');
select throws_ok($$select admin_create_athletes(pg_temp.teams('Troisième Pays Inventé', 'QQD', 'M'))$$,
  '23505', null, 'two teams of the same country and sex in one batch are refused');
select throws_ok($$select admin_create_athletes(pg_temp.one('Homonyme Inventée', 'BEL', 'F', false))$$,
  '23505', null, 'an athlete of the same name and sex is refused, whatever the country');
select throws_ok($$select admin_create_athletes(pg_temp.one('Homonyme Inventée', 'FRA', 'X', false))$$,
  '23505', null, 'an athlete of the same name is refused when the sex is not known (mixed event)');
select lives_ok($$select admin_create_athletes(pg_temp.one('Homonyme Inventée', 'FRA', 'M', false))$$,
  'a man with the name of a woman is another athlete (#2945)');
select throws_ok($$select admin_create_athletes(pg_temp.one('homonyme INVENTEE', 'FRA', 'M', false))$$,
  '23505', null, 'a second man of that name is refused');
select lives_ok($$select admin_import_program('relay-meet-2100',
    (select jsonb_agg(jsonb_set(e, '{discipline}', '"800 m"')) from jsonb_array_elements(pg_temp.relays()) e),
    (select jsonb_agg(a || '{"team": false}') from jsonb_array_elements(pg_temp.teams('Camille Inventé', 'FRA')) a))$$,
  'a program with a man and a woman of the same name is created (#2945)');
select is((select array_agg(e.gender || ':' || a.gender order by e.gender) from entries en
           join events e on e.id = en.event_id join athletes a on a.id = en.athlete_id
           where a.name = 'Camille Inventé'),
  array['F:F', 'M:M'], 'each is entered in the final of their sex');
select throws_ok($$select admin_create_athletes(pg_temp.one('Homonyme Inventée', 'FRA', 'M', true))$$,
  '23505', null, 'a team with the name of an athlete is refused');
select throws_ok($$select admin_create_athletes(pg_temp.one('Pays Inventé', 'QQA', 'M', false))$$,
  '23505', null, 'an athlete with the name of a team is refused');

select * from finish();
rollback;
