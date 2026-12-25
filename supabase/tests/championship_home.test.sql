-- pgTAP: the card of the championship games on the home (#2345): the signed-in player's own data
-- only, nothing for a visitor or a blocked player, nothing of a draft.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(13);

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('7f450000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.sign_in(n int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(n),
    'role', 'authenticated')::text, true)
$$;
-- The national team of one of this file's competitions, as the caller gets it.
create function pg_temp.mine(p_slug text) returns jsonb language sql as $$
  select c -> 'national_team' from jsonb_array_elements(home_championship_games()) c
  where c ->> 'slug' = p_slug
$$;
grant execute on function pg_temp.u(int) to anon, authenticated;
grant execute on function pg_temp.sign_in(int) to anon, authenticated;
grant execute on function pg_temp.mine(text) to anon, authenticated;

-- 1 Ana; 2 Bob; 3 Cleo, blocked.
insert into auth.users (id, email)
select pg_temp.u(n), 'home-' || n || '@example.test' from generate_series(1, 3) n;
insert into profiles (id, pseudo, age_confirmed_at)
select pg_temp.u(n), (array['Ana', 'Bob', 'Cleo'])[n] || ' Accueil', now()
from generate_series(1, 3) n;
update profiles set blocked_at = now() where id = pg_temp.u(3);

insert into competitions (slug, name, starts_on, ends_on)
select 'home-' || s, 'Mondiaux ' || s, current_date + 60, current_date + 69
from unnest(array['open', 'draft']) s;
insert into national_team_games
  (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
   rare_below_percent, rare_min_players, final_points, published_at)
select id, current_date - 9, now() + interval '30 days', 3, 1, 1, 2, 10, 50,
       '{8,7,6,5,4,3,2,1}', case when slug = 'home-open' then now() end
from competitions where slug like 'home-%';
insert into athletes (id, slug, name, country_code, gender)
values (md5('home-ada')::uuid, 'home-ada', 'Ada Accueil', 'FRA', 'F');
insert into national_team_picks (competition_id, user_id, athlete_id)
select id, pg_temp.u(1), md5('home-ada')::uuid from competitions where slug = 'home-open';

select ok(not has_function_privilege('anon', 'home_championship_games()', 'execute'),
          'a visitor cannot call it');
select ok(has_function_privilege('authenticated', 'home_championship_games()', 'execute'),
          'a signed-in player can');

set local role authenticated;
select pg_temp.sign_in(1);
select is(pg_temp.mine('home-open') ->> 'picked', '1', 'Ana reads her own pick');
select is(pg_temp.mine('home-draft'), null, 'a draft is not shown');
select pg_temp.sign_in(2);
select is(pg_temp.mine('home-open') ->> 'picked', '0', 'Bob reads nothing of Ana');
select pg_temp.sign_in(3);
select is(home_championship_games(), '[]'::jsonb, 'a blocked player gets nothing');
reset role;

-- The lock passed and the real selection was published three days ago: nothing left to show.
alter table national_team_games disable trigger national_team_frozen;
update national_team_games set lock_at = now() - interval '4 days'
where competition_id = (select id from competitions where slug = 'home-open');
alter table national_team_games enable trigger national_team_frozen;
insert into national_team_selections (competition_id, announced_on, published_at)
select id, current_date - 3, now() - interval '3 days' from competitions where slug = 'home-open';

set local role authenticated;
select pg_temp.sign_in(1);
select is(pg_temp.mine('home-open'), null, 'an old announcement is not shown');
reset role;

update national_team_selections set published_at = now()
where competition_id = (select id from competitions where slug = 'home-open');
set local role authenticated;
select pg_temp.sign_in(1);
select is(pg_temp.mine('home-open') #>> '{announcement,rank}', '1', 'a fresh one gives her place');
select pg_temp.sign_in(2);
select is(pg_temp.mine('home-open'), null, 'and nothing to who picked nobody');
reset role;

-- A cheater excluded from the general ranking of the season (#2504) has no place, and the next one
-- moves up; the undo gives everything back.
insert into athletes (id, slug, name, country_code, gender)
values (md5('home-bea')::uuid, 'home-bea', 'Bea Accueil', 'FRA', 'F');
insert into national_team_picks (competition_id, user_id, athlete_id)
select id, pg_temp.u(2), md5('home-bea')::uuid from competitions where slug = 'home-open';
insert into national_team_selected (competition_id, athlete_id, rare, points)
select id, md5('home-ada')::uuid, false, 1 from competitions where slug = 'home-open';
create function pg_temp.place() returns text language sql as $$
  select (a ->> 'rank') || '/' || (a ->> 'players')
  from (select pg_temp.mine('home-open') -> 'announcement' as a) x
$$;
grant execute on function pg_temp.place() to authenticated;
set local role authenticated;
select pg_temp.sign_in(2);
select is(pg_temp.place(), '2/2', 'Bob is behind Ana');
reset role;
insert into ranking_exclusions (user_id, season, reason)
select pg_temp.u(1), season_of(ends_on), 'other' from competitions where slug = 'home-open';
set local role authenticated;
select is(pg_temp.place(), '1/1', 'Ana excluded, he moves up');
select pg_temp.sign_in(1);
select is(pg_temp.place(), null, 'and she has no place');
reset role;
delete from ranking_exclusions where user_id = pg_temp.u(1);
set local role authenticated;
select pg_temp.sign_in(2);
select is(pg_temp.place(), '2/2', 'the exclusion gone, everything is back');

select * from finish();
rollback;
