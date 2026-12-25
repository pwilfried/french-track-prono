-- pgTAP: « Ma sélection », its rules (#2342). Only an admin with a second factor sets and publishes
-- them; a player never reads a draft; impossible rules are refused by the database; nothing changes
-- after the publication, even for the owner of the database.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(43);

insert into auth.users (id, email) values
  ('7f420000-0000-0000-0000-000000000001', 'admin-selection@example.test'),
  ('7f420000-0000-0000-0000-000000000002', 'ana-selection@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('7f420000-0000-0000-0000-000000000001', 'Arbitre Equipe', now(), true),
  ('7f420000-0000-0000-0000-000000000002', 'Ana Equipe', now(), false);
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('7f42c000-0000-0000-0000-000000000001', 'mondiaux-equipe-2031', 'Mondiaux Équipe',
   current_date + 80, current_date + 88);
-- The French athletes of the seed do not count here: ten women, ten men, one relay team.
update athletes set country_code = 'BEL' where country_code = 'FRA';
insert into athletes (slug, name, country_code, gender, kind)
select 'equipe-' || g || n, 'Équipe ' || g || n, 'FRA', g, 'athlete'::athlete_kind
from unnest(array['F', 'M']) g, generate_series(1, 10) n
union all select 'equipe-relais', 'France Équipe', 'FRA', 'F', 'team'::athlete_kind;

-- Saves the proposed rules with one change, as the back-office sends them.
create function pg_temp.save(p_change jsonb default '{}') returns void language sql as $$
  select admin_save_national_team(
    coalesce(r ->> 'slug', 'mondiaux-equipe-2031'), (r ->> 'opens_on')::date,
    (r ->> 'lock_at')::timestamptz, (r ->> 'team_size')::int, (r ->> 'min_per_gender')::int,
    (r ->> 'selection_points')::int, (r ->> 'rare_bonus')::int, (r ->> 'rare_below_percent')::int,
    (r ->> 'rare_min_players')::int,
    array(select value::int from jsonb_array_elements_text(r -> 'final_points')))
  from (select jsonb_build_object(
    'opens_on', current_date + 10, 'lock_at', now() + interval '40 days', 'team_size', 15,
    'min_per_gender', 5, 'selection_points', 1, 'rare_bonus', 2, 'rare_below_percent', 10,
    'rare_min_players', 50, 'final_points', '[8, 7, 6, 5, 4, 3, 2, 1]'::jsonb) || p_change) x(r)
$$;
grant execute on function pg_temp.save(jsonb) to authenticated, anon;
create function pg_temp.act_as(p_user int, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', '7f420000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated',
    'aal', p_aal)::text, true)
$$;
grant execute on function pg_temp.act_as(int, text) to authenticated;

-- A visitor.
set local role anon;
select throws_ok($$select pg_temp.save()$$, '42501', null, 'a visitor does not save');
select throws_ok($$select admin_national_team('mondiaux-equipe-2031')$$, '42501', null,
  'a visitor does not read the settings');
select throws_ok($$select admin_publish_national_team('mondiaux-equipe-2031')$$, '42501', null,
  'a visitor does not publish');
select throws_ok($$select * from national_team_games$$, '42501', null,
  'a visitor does not read the games');

set local role authenticated;

-- An admin without the second factor.
select pg_temp.act_as(1, 'aal1');
select throws_ok($$select pg_temp.save()$$, '42501', null,
  'an admin without the second factor does not save');
select throws_ok($$select admin_national_team('mondiaux-equipe-2031')$$, '42501', null,
  'an admin without the second factor does not read a draft');
select throws_ok($$select admin_publish_national_team('mondiaux-equipe-2031')$$, '42501', null,
  'an admin without the second factor does not publish');

-- The admin.
select pg_temp.act_as(1, 'aal2');
select is(admin_national_team('mondiaux-equipe-2031'),
  '{"game": null, "french": {"women": 10, "men": 10}}'::jsonb,
  'no game before the first save; the French athletes are counted without the relay teams');
select throws_ok($$select admin_publish_national_team('mondiaux-equipe-2031')$$, 'FT114', null,
  'nothing to publish before the first save');
select throws_ok($$select pg_temp.save('{"slug": "nulle-part"}')$$, 'FT004', null,
  'an unknown competition is refused');
select lives_ok($$select pg_temp.save()$$, 'the admin saves the proposed rules');
select lives_ok($$select pg_temp.save('{"team_size": 12, "rare_bonus": 3}')$$,
  'the admin edits the draft');
select is(admin_national_team('mondiaux-equipe-2031') -> 'game' ->> 'team_size', '12',
  'the edit replaces the previous draft');

-- Rules that cannot hold.
select throws_like($$select pg_temp.save(jsonb_build_object('lock_at', now() + interval '5 days'))$$,
  '%national_team_games_dates%', 'a lock before the opening is refused');
select throws_like($$select pg_temp.save(jsonb_build_object('lock_at',
  (current_date + 10)::timestamp at time zone 'Europe/Paris'))$$,
  '%national_team_games_dates%', 'a lock at the opening is refused');
select throws_like($$select pg_temp.save('{"min_per_gender": 8}')$$,
  '%national_team_games_gender%', 'a minimum per gender above half the team is refused');
select throws_like($$select pg_temp.save('{"min_per_gender": -1}')$$,
  '%national_team_games_gender%', 'a negative minimum per gender is refused');
select throws_like($$select pg_temp.save('{"team_size": 0, "min_per_gender": 0}')$$,
  '%national_team_games_size%', 'an empty team is refused');
select throws_like($$select pg_temp.save('{"team_size": 51}')$$,
  '%national_team_games_size%', 'more than 50 athletes are refused');
select throws_like($$select pg_temp.save('{"selection_points": -1}')$$,
  '%national_team_games_points%', 'negative selection points are refused');
select throws_like($$select pg_temp.save('{"rare_bonus": -1}')$$,
  '%national_team_games_points%', 'a negative rare bonus is refused');
select throws_like($$select pg_temp.save('{"final_points": [8, 7, 6, 5, 4, 3, 2, -1]}')$$,
  '%national_team_games_points%', 'negative points in a final are refused');
select throws_like($$select pg_temp.save('{"final_points": [8, 7, 6, 5, 4, 3, 2, null]}')$$,
  '%national_team_games_points%', 'a place without points is refused');
select throws_like($$select pg_temp.save('{"final_points": [8, 7, 6]}')$$,
  '%national_team_games_points%', 'a scale of three places is refused');
select throws_like($$select pg_temp.save('{"rare_below_percent": 101}')$$,
  '%national_team_games_rare%', 'a share above 100 % is refused');
select throws_like($$select pg_temp.save('{"rare_min_players": 0}')$$,
  '%national_team_games_rare%', 'no player at all for the bonus is refused');

-- The player: no draft, no write.
select pg_temp.act_as(2, 'aal2');
select is((select count(*) from national_team_games)::int, 0, 'a player does not read a draft');
select throws_ok($$select admin_national_team('mondiaux-equipe-2031')$$, '42501', null,
  'a player does not read the settings');
select throws_ok($$select pg_temp.save()$$, '42501', null, 'a player does not save');
select throws_ok($$select admin_publish_national_team('mondiaux-equipe-2031')$$, '42501', null,
  'a player does not publish');
select throws_ok($$update national_team_games set published_at = now()$$, '42501', null,
  'a player writes nothing in the table');

-- Publication.
select pg_temp.act_as(1, 'aal2');
select pg_temp.save('{"team_size": 21}');
select throws_ok($$select admin_publish_national_team('mondiaux-equipe-2031')$$, 'FT116', null,
  'fewer French athletes in the app than athletes to pick: not published');
select pg_temp.save('{"team_size": 15}');
reset role;
update athletes set country_code = 'BEL' where slug in ('equipe-F1', 'equipe-F2', 'equipe-F3',
  'equipe-F4', 'equipe-F5', 'equipe-F6');
insert into athletes (slug, name, country_code, gender)
select 'equipe-M' || n, 'Équipe M' || n, 'FRA', 'M' from generate_series(11, 16) n;
set local role authenticated;
select throws_ok($$select admin_publish_national_team('mondiaux-equipe-2031')$$, 'FT117', null,
  'four French women for a minimum of five: not published');
select pg_temp.save('{"min_per_gender": 4}');
select pg_temp.save(jsonb_build_object('min_per_gender', 4, 'lock_at', now() + interval '81 days'));
select throws_ok($$select admin_publish_national_team('mondiaux-equipe-2031')$$, 'FT115', null,
  'a lock after the start of the championship is not published');
select pg_temp.save(jsonb_build_object('min_per_gender', 4, 'opens_on', current_date - 10,
  'lock_at', now() - interval '1 minute'));
select throws_ok($$select admin_publish_national_team('mondiaux-equipe-2031')$$, 'FT115', null,
  'a lock already passed is not published');
select pg_temp.save('{"min_per_gender": 4}');
select lives_ok($$select admin_publish_national_team('mondiaux-equipe-2031')$$,
  'the admin publishes the game');
select throws_ok($$select pg_temp.save('{"team_size": 10, "min_per_gender": 4}')$$, 'FT113', null,
  'the admin no longer changes a published game');
select throws_ok($$select admin_publish_national_team('mondiaux-equipe-2031')$$, 'FT113', null,
  'a game is published once');

select pg_temp.act_as(2, 'aal1');
select is((select team_size from national_team_games), 15, 'a player reads a published game');
reset role;
update competitions set is_draft = true where slug = 'mondiaux-equipe-2031';
set local role authenticated;
select is((select count(*) from national_team_games)::int, 0,
  'a player does not read the game of a competition still in draft');

-- Even the owner of the database.
reset role;
select throws_ok($$update national_team_games set lock_at = lock_at + interval '1 day'$$, 'FT113',
  null, 'a published lock does not move, even for the owner of the database');
select throws_ok($$delete from national_team_games$$, 'FT113', null,
  'a published game is not deleted');
select lives_ok($$delete from competitions where slug = 'mondiaux-equipe-2031'$$,
  'a competition is deleted with its published game');

select * from finish();
rollback;
