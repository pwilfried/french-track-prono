-- pgTAP (#3049): an admin takes an athlete already predicted off a start list, once confirmed and
-- only before the lock. The podiums keep their pick, the athlete can no longer be picked, their odds
-- go, and their name stays readable. Everything is rolled back at the end.
begin;
select plan(29);

insert into auth.users (id, email) values
  ('e3049000-0000-0000-0000-000000000001', 'premiere@example.test'),
  ('e3049000-0000-0000-0000-000000000002', 'deuxieme@example.test'),
  ('e3049000-0000-0000-0000-000000000003', 'admin3049@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('e3049000-0000-0000-0000-000000000001', 'Forfait Un', now()),
  ('e3049000-0000-0000-0000-000000000002', 'Forfait Deux', now()),
  ('e3049000-0000-0000-0000-000000000003', 'Forfait Admin', now());
update profiles set is_admin = true where id = 'e3049000-0000-0000-0000-000000000003';

insert into competitions (slug, name, starts_on, ends_on, odds_enabled)
values ('forfait-3049', 'Meeting Forfait', current_date + 2, current_date + 2, true);
insert into athletes (slug, name, country_code, gender)
select 'forfait-3049-' || n, 'Forfait ' || n, 'FRA', 'F' from generate_series(1, 6) n;

create temp table fixture as
with e as (
  insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
  select id, 'forfait-3049-100m', '100 m', 'F', now() + interval '2 days', now() + interval '1 day'
  from competitions where slug = 'forfait-3049' returning id
)
select e.id as event_id,
       array(select id from athletes where slug like 'forfait-3049-%' order by slug) as athletes from e;
grant select on fixture to authenticated, anon;

create function pg_temp.list(p_ns int[]) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('athlete_id', f.athletes[n], 'season_best', ''))
  from fixture f, unnest(p_ns) n
$$;
create function pg_temp.a(p_n int) returns uuid language sql stable as $$
  select athletes[p_n] from fixture
$$;
create function pg_temp.ev() returns uuid language sql stable as $$ select event_id from fixture $$;
create function pg_temp.as_user(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', 'e3049000-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function pg_temp.odds(p_ns int[]) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('athlete_id', f.athletes[n], 'odds', 2))
         || '[{"athlete_id":null,"odds":9}]'::jsonb
  from fixture f, unnest(p_ns) n
$$;
grant execute on function pg_temp.list(int[]) to authenticated;
grant execute on function pg_temp.a(int) to authenticated;
grant execute on function pg_temp.ev() to authenticated, anon;
grant execute on function pg_temp.as_user(int) to authenticated;
grant execute on function pg_temp.odds(int[]) to authenticated;

set local role authenticated;
select pg_temp.as_user(3);
select set_start_list(pg_temp.ev(), pg_temp.list('{1,2,3,4,5}'));
select admin_set_event_odds(pg_temp.ev(), pg_temp.odds('{1,2,3,4,5}'));
select pg_temp.as_user(1);
insert into predictions (user_id, event_id, p1, p2, p3)
values ('e3049000-0000-0000-0000-000000000001', pg_temp.ev(), pg_temp.a(1), pg_temp.a(2), pg_temp.a(3));
select pg_temp.as_user(2);
insert into predictions (user_id, event_id, p1, p2, p3)
values ('e3049000-0000-0000-0000-000000000002', pg_temp.ev(), pg_temp.a(2), pg_temp.a(1), pg_temp.a(4));

-- Who counts the players.
select throws_ok($$select * from admin_start_list_picks(pg_temp.ev())$$, '42501', null,
  'a player does not read how many players picked an athlete');
select throws_ok($$select set_start_list(pg_temp.ev(), pg_temp.list('{2,3,4,5}'), array[pg_temp.a(1)])$$,
  '42501', null, 'a player takes nobody off a start list');
select pg_temp.as_user(3);
select results_eq(
  $$select name, players from admin_start_list_picks(pg_temp.ev()) order by name$$,
  $$values ('Forfait 1', 2), ('Forfait 2', 2), ('Forfait 3', 1), ('Forfait 4', 1)$$,
  'the admin reads how many players picked each athlete');

-- Not confirmed: nothing changes.
select throws_ok($$select set_start_list(pg_temp.ev(), pg_temp.list('{2,3,4,5}'))$$,
  'FT141', null, 'an athlete already predicted needs a confirmation');
select throws_ok($$select set_start_list(pg_temp.ev(), pg_temp.list('{3,4,5}'), array[pg_temp.a(1)])$$,
  'FT141', null, 'the confirmation counts for the athletes it names only');
select is((select count(*)::int from entries where event_id = pg_temp.ev()), 5,
  'the start list is unchanged without the confirmation');

-- Confirmed.
select lives_ok($$select set_start_list(pg_temp.ev(), pg_temp.list('{2,3,4,5,6}'), array[pg_temp.a(1)])$$,
  'an athlete already predicted leaves the start list once confirmed');
select is((select count(*)::int from entries where event_id = pg_temp.ev() and athlete_id = pg_temp.a(1)), 0,
  'they are no longer entered');
select is((select count(*)::int from entries where event_id = pg_temp.ev() and athlete_id = pg_temp.a(6)), 1,
  'the missing finalist joins in the same go');
select is((select count(*)::int from event_odds where event_id = pg_temp.ev() and athlete_id = pg_temp.a(1)), 0,
  'their odds go');
select is((select count(*)::int from event_odds where event_id = pg_temp.ev()), 5,
  'the other odds stay');
select throws_ok($$select admin_set_event_odds(pg_temp.ev(), pg_temp.odds('{1,2,3}'))$$,
  '22023', null, 'their odds cannot be set again');
select throws_ok($$insert into entry_withdrawals (event_id, athlete_id) values (pg_temp.ev(), pg_temp.a(2))$$,
  '42501', null, 'nobody writes a withdrawal by hand');

select pg_temp.as_user(1);
select results_eq(
  $$select p1, p2, p3 from predictions where event_id = pg_temp.ev()$$,
  $$values (pg_temp.a(1), pg_temp.a(2), pg_temp.a(3))$$,
  'the podium keeps the pick');
select throws_ok(
  $$update predictions set p1 = pg_temp.a(1), p2 = pg_temp.a(3), p3 = pg_temp.a(2) where event_id = pg_temp.ev()$$,
  'FT006', null, 'a podium with the withdrawn athlete is no longer saved');
select lives_ok($$update predictions set p1 = pg_temp.a(5) where event_id = pg_temp.ev()$$,
  'the player replaces them');
reset role;
set local role anon;
select results_eq(
  $$select a.name from entry_withdrawals w join athletes a on a.id = w.athlete_id where w.event_id = pg_temp.ev()$$,
  $$values ('Forfait 1')$$, 'their name stays readable');

-- Without odds, the start list decides.
reset role;
update competitions set odds_enabled = false where slug = 'forfait-3049';
set local role authenticated;
select pg_temp.as_user(1);
select throws_ok($$update predictions set p1 = pg_temp.a(1) where event_id = pg_temp.ev()$$,
  '23503', null, 'without odds either, the withdrawn athlete is not picked');
reset role;
update competitions set odds_enabled = true where slug = 'forfait-3049';

-- Merging: the withdrawn file goes into the one that took its place; the picks follow.
insert into athletes (slug, name, country_code, gender) values ('forfait-3049-9', 'Forfait 9', 'FRA', 'F');
set local role authenticated;
select pg_temp.as_user(3);
select lives_ok(
  $$select admin_merge_athlete(pg_temp.a(1), (select id from athletes where slug = 'forfait-3049-9'))$$,
  'a withdrawn athlete is merged into another file');
reset role;
select is(
  (select p2 from predictions where user_id = 'e3049000-0000-0000-0000-000000000002'),
  (select id from athletes where slug = 'forfait-3049-9'), 'the pick follows the merge');
select results_eq($$select athlete_id from entry_withdrawals where event_id = pg_temp.ev()$$,
  $$select id from athletes where slug = 'forfait-3049-9'$$, 'the withdrawal follows the merge');
set local role authenticated;
select pg_temp.as_user(3);
select throws_ok(
  $$select admin_merge_athlete((select id from athletes where slug = 'forfait-3049-9'), pg_temp.a(2))$$,
  '23503', null, 'two athletes named in one podium are not merged');

-- Back on the start list.
select lives_ok(
  $$select set_start_list(pg_temp.ev(), pg_temp.list('{2,3,4,5,6}') || jsonb_build_array(jsonb_build_object(
      'athlete_id', (select id from athletes where slug = 'forfait-3049-9'))))$$,
  'the admin puts the athlete back');
select is((select count(*)::int from entry_withdrawals where event_id = pg_temp.ev()), 0,
  'an athlete back on the start list is no longer withdrawn');

-- Ranked, or locked: refused, even confirmed.
reset role;
insert into results (event_id, athlete_id, rank) select pg_temp.ev(), pg_temp.a(3), 1;
set local role authenticated;
select throws_ok($$select set_start_list(pg_temp.ev(), pg_temp.list('{2,4,5,6}'), array[pg_temp.a(3), (select id from athletes where slug = 'forfait-3049-9')])$$,
  '23503', null, 'a ranked athlete stays, even confirmed');
reset role;
delete from results where event_id = pg_temp.ev();
update events set lock_at = now() - interval '1 minute' where id = pg_temp.ev();
set local role authenticated;
select throws_ok($$select set_start_list(pg_temp.ev(), pg_temp.list('{2,3,5,6}') || jsonb_build_array(jsonb_build_object(
      'athlete_id', (select id from athletes where slug = 'forfait-3049-9'))), array[pg_temp.a(4)])$$,
  '23503', null, 'once locked, a predicted athlete stays, even confirmed');

-- Rights.
select is(has_function_privilege('anon', 'set_start_list(uuid,jsonb,uuid[])', 'execute'), false,
  'a visitor cannot call set_start_list');
select is(has_function_privilege('anon', 'admin_import_start_list(uuid,jsonb,jsonb,uuid[])', 'execute'), false,
  'a visitor cannot call admin_import_start_list');
select is(has_function_privilege('anon', 'admin_start_list_picks(uuid)', 'execute'), false,
  'a visitor cannot call admin_start_list_picks');

select * from finish();
rollback;
