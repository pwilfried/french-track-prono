-- pgTAP: a player picks their French team (#2098). Only between the opening and the lock of a
-- published game, French athletes only, within the size of the team and the minimum per gender; a
-- player reads and changes their own picks only, and never learns who picked whom.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(53);

insert into auth.users (id, email) values
  ('7f980000-0000-0000-0000-000000000001', 'ana-picks@example.test'),
  ('7f980000-0000-0000-0000-000000000002', 'bob-picks@example.test'),
  ('7f980000-0000-0000-0000-000000000003', 'blocked-picks@example.test'),
  ('7f980000-0000-0000-0000-000000000004', 'admin-picks@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('7f980000-0000-0000-0000-000000000001', 'Ana Picks', now(), false),
  ('7f980000-0000-0000-0000-000000000002', 'Bob Picks', now(), false),
  ('7f980000-0000-0000-0000-000000000003', 'Blocked Picks', now(), false),
  ('7f980000-0000-0000-0000-000000000004', 'Arbitre Picks', now(), true);
update profiles set blocked_at = now() where id = '7f980000-0000-0000-0000-000000000003';

-- Four athletes to pick, at least one per gender: three at most of the same one.
insert into competitions (slug, name, starts_on, ends_on, is_draft)
select 'picks-' || s, 'Mondiaux ' || s, current_date + 60, current_date + 69, s = 'draft'
from unnest(array['open', 'soon', 'unpublished', 'draft', 'locked']) s;
insert into national_team_games
  (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
   rare_below_percent, rare_min_players, final_points, published_at)
select id, current_date + case slug when 'picks-soon' then 5 else -5 end,
       now() + case slug when 'picks-locked' then interval '-1 hour' else interval '30 days' end,
       4, 1, 1, 2, 10, 50, '{8,7,6,5,4,3,2,1}',
       case when slug <> 'picks-unpublished' then now() end
from competitions where slug like 'picks-%';

-- French: five women, five men, one relay; one Belgian.
create function pg_temp.a(p_code text) returns uuid language sql immutable as $$
  select md5('picks-' || p_code)::uuid
$$;
grant execute on function pg_temp.a(text) to anon, authenticated;
insert into athletes (id, slug, name, country_code, gender, kind, birth_date)
select pg_temp.a(g || n), 'picks-' || lower(g) || n, 'Choix ' || g || n, 'FRA', g,
       'athlete'::athlete_kind, date '2001-02-03'
from unnest(array['F', 'M']) g, generate_series(1, 5) n
union all select pg_temp.a('relay'), 'picks-relay', 'Choix Relais', 'FRA', 'F', 'team', null
union all select pg_temp.a('bel'), 'picks-bel', 'Choix Belge', 'BEL', 'F', 'athlete', null;
insert into athlete_disciplines (athlete_id, discipline, is_primary) values
  (pg_temp.a('F1'), '100 m', false), (pg_temp.a('F1'), '200 m', true);

create function pg_temp.act_as(p_user int, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', '7f980000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated',
    'aal', p_aal)::text, true)
$$;
grant execute on function pg_temp.act_as(int, text) to authenticated;
create function pg_temp.pick(p_code text, p_picked boolean default true, p_game text default 'open')
returns void language sql as $$
  select set_national_team_pick('picks-' || p_game, pg_temp.a(p_code), p_picked)
$$;
grant execute on function pg_temp.pick(text, boolean, text) to anon, authenticated;
create function pg_temp.mine() returns text language sql as $$
  select string_agg(p ->> 'name', ', ' order by n)
  from jsonb_array_elements(my_national_team('picks-open') -> 'picks') with ordinality t(p, n)
$$;
grant execute on function pg_temp.mine() to authenticated;

-- Rights.
select ok(not has_function_privilege('anon', 'my_national_team(text)', 'execute'),
  'a visitor does not read the game');
select ok(not has_function_privilege('anon', 'national_team_athletes(text)', 'execute'),
  'a visitor does not list its athletes');
select ok(not has_function_privilege('anon', 'set_national_team_pick(text, uuid, boolean)', 'execute'),
  'a visitor does not pick');
select ok(not has_function_privilege('authenticated', 'private.open_national_team(text)', 'execute'),
  'the opening check is for the functions only');
select ok(not has_function_privilege('authenticated', 'private.national_team_athlete(athletes)', 'execute'),
  'so is the athlete of the page');
select ok(not has_table_privilege('anon', 'national_team_picks', 'select'),
  'a visitor reads no pick');

set local role authenticated;
select pg_temp.act_as(1);

-- Reading.
select is(my_national_team('picks-open') - 'lock_at' - 'ends_on', jsonb_build_object(
  'team_size', 4, 'min_per_gender', 1, 'selection_points', 1, 'rare_bonus', 2,
  'rare_below_percent', 10, 'rare_min_players', 50, 'final_points', '[8,7,6,5,4,3,2,1]'::jsonb,
  'picks', '[]'::jsonb, 'announcement', null, 'finals', '[]'::jsonb), 'a player reads the rules and no pick yet');
select is((my_national_team('picks-open') ->> 'lock_at')::timestamptz, now() + interval '30 days',
  'and the lock');
select is(my_national_team('picks-soon'), null, 'nothing before the opening');
select is(my_national_team('picks-unpublished'), null, 'nothing before the publication');
select is(my_national_team('picks-draft'), null, 'nothing of a draft competition');
select is(my_national_team('picks-nowhere'), null, 'nothing of an unknown competition');
select is((select count(*) from jsonb_array_elements(national_team_athletes('picks-open')) a
           where a ->> 'name' like 'Choix %')::int, 10,
  'the French athletes, without the relay nor the Belgian');
select is((select a from jsonb_array_elements(national_team_athletes('picks-open')) a
           where a ->> 'name' = 'Choix F1'),
  jsonb_build_object('id', pg_temp.a('F1'), 'name', 'Choix F1', 'gender', 'F', 'disciplines',
    '[{"name": "200 m", "family": "sprint"}, {"name": "100 m", "family": "sprint"}]'::jsonb),
  'an athlete comes with their events, the main one first, and nothing else (no birth date)');
select is(national_team_athletes('picks-soon'), '[]', 'no athlete before the opening');

-- Picking, one athlete at a time.
select lives_ok($$select pg_temp.pick('M1')$$, 'an athlete is picked');
select lives_ok($$select pg_temp.pick('M1')$$, 'the same pick again changes nothing');
select lives_ok($$select pg_temp.pick('F1')$$, 'another is added');
select is(pg_temp.mine(), 'Choix M1, Choix F1', 'the picks keep their order');
select lives_ok($$select pg_temp.pick('M1', false)$$, 'an athlete is taken out');
select lives_ok($$select pg_temp.pick('M1', false)$$, 'twice changes nothing');
select is(pg_temp.mine(), 'Choix F1', 'the others stay');
select throws_ok($$select pg_temp.pick('bel')$$, 'FT120', null, 'a foreign athlete is refused');
select throws_ok($$select pg_temp.pick('relay')$$, 'FT120', null, 'a relay team is refused');
select throws_ok($$select pg_temp.pick('nobody')$$, 'FT120', null, 'an unknown athlete is refused');
select throws_ok($$select set_national_team_pick('picks-open', null, true)$$, 'FT120', null,
  'no athlete is refused');
select throws_ok($$select pg_temp.pick('F2', null)$$, '22023', null,
  'neither picked nor taken out is refused');

-- The minimum per gender, then the size of the team.
select lives_ok($$select pg_temp.pick('F2')$$, 'a second woman');
select lives_ok($$select pg_temp.pick('F3')$$, 'a third woman');
select throws_ok($$select pg_temp.pick('F4')$$, 'FT122', null,
  'the last place is kept for a man');
select lives_ok($$select pg_temp.pick('F3')$$, 'an athlete already picked is still accepted');
select lives_ok($$select pg_temp.pick('M2')$$, 'a man takes it');
select throws_ok($$select pg_temp.pick('M3')$$, 'FT121', null, 'a complete team takes nobody else');
select lives_ok($$select pg_temp.pick('F3', false)$$, 'a place is freed');
select lives_ok($$select pg_temp.pick('M3')$$, 'and taken by a man');

-- Not open, or locked.
select throws_ok($$select pg_temp.pick('F1', true, 'soon')$$, 'FT118', null,
  'no pick before the opening');
select throws_ok($$select pg_temp.pick('F1', true, 'unpublished')$$, 'FT118', null,
  'no pick before the publication');
select throws_ok($$select pg_temp.pick('F1', true, 'draft')$$, 'FT118', null,
  'no pick on a draft competition');
select throws_ok($$select pg_temp.pick('F1', true, 'locked')$$, 'FT119', null,
  'no pick after the lock');
select throws_ok($$select pg_temp.pick('F1', false, 'locked')$$, 'FT119', null,
  'nobody is taken out after the lock');
select isnt(my_national_team('picks-locked'), null, 'the game is still read after the lock');

-- Never around the function.
select throws_ok($$insert into national_team_picks (competition_id, user_id, athlete_id)
  select id, '7f980000-0000-0000-0000-000000000001', pg_temp.a('F5') from competitions
  where slug = 'picks-locked'$$, '42501', null, 'a player does not insert a pick directly');
select throws_ok($$delete from national_team_picks$$, '42501', null,
  'a player does not delete a pick directly');
select is((select count(*) from national_team_picks)::int, 4, 'a player reads their own picks');

-- Another player, a blocked player.
select pg_temp.act_as(2);
select is((select count(*) from national_team_picks)::int, 0, 'nobody reads the picks of another');
select is(pg_temp.mine(), null, 'nor through the page');
select lives_ok($$select pg_temp.pick('F1'), pg_temp.pick('F5')$$, 'each player has their own team');
select pg_temp.act_as(3);
select throws_ok($$select pg_temp.pick('F1')$$, 'FT014', null, 'a blocked player does not pick');

-- A picked athlete is not deleted; a merge moves the picks, once for who picked both.
reset role;
select ok('predictions' = any (private.athlete_uses(pg_temp.a('F5'))),
  'a picked athlete is in use');
set local role authenticated;
select pg_temp.act_as(4, 'aal2');
select lives_ok($$select admin_merge_athlete(pg_temp.a('F1'), pg_temp.a('F2'))$$,
  'a picked athlete is merged');
reset role;
select is((select count(*) from national_team_picks
           where user_id = '7f980000-0000-0000-0000-000000000001'
             and athlete_id = pg_temp.a('F2'))::int, 1,
  'a player who picked both keeps one');
select is((select count(*) from national_team_picks
           where user_id = '7f980000-0000-0000-0000-000000000002'
             and athlete_id = pg_temp.a('F2'))::int, 1,
  'the pick of a player follows the athlete kept');

-- The picks go with the account.
delete from profiles where id = '7f980000-0000-0000-0000-000000000002';
select is((select count(*) from national_team_picks
           where user_id = '7f980000-0000-0000-0000-000000000002')::int, 0,
  'the picks go with the account');

select * from finish();
rollback;
