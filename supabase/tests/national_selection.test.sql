-- pgTAP: the real selection of « Ma sélection » (#2343). Only an admin with a second factor enters
-- it, once the players can no longer pick; no share is read before the lock, nor any other than the
-- great absent after it; blocked players do not count; a wave or a correction is a line of the
-- Historique. Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(55);

insert into auth.users (id, email)
select ('7f990000-0000-0000-0000-00000000000' || n)::uuid, 'sel-' || n || '@example.test'
from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select ('7f990000-0000-0000-0000-00000000000' || n)::uuid, 'Joueur Sel ' || n, now(), n = 4
from generate_series(1, 5) n;

insert into competitions (slug, name, starts_on, ends_on)
select 'sel-' || s, 'Mondiaux ' || s, current_date + 60, current_date + 69
from unnest(array['locked', 'open', 'unpublished']) s;
insert into national_team_games
  (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
   rare_below_percent, rare_min_players, final_points, published_at)
select id, current_date - 9,
       now() + case slug when 'sel-locked' then interval '-2 days' else interval '30 days' end,
       4, 1, 1, 2, 10, 50, '{8,7,6,5,4,3,2,1}',
       case when slug <> 'sel-unpublished' then now() end
from competitions where slug like 'sel-%';

create function pg_temp.a(p_code text) returns uuid language sql immutable as $$
  select md5('sel-' || p_code)::uuid
$$;
grant execute on function pg_temp.a(text) to anon, authenticated;
insert into athletes (id, slug, name, country_code, gender, kind)
select pg_temp.a(g || n), 'sel-' || lower(g) || n, 'Retenu ' || g || n, 'FRA', g,
       'athlete'::athlete_kind
from unnest(array['F', 'M']) g, generate_series(1, 4) n
union all select pg_temp.a('relay'), 'sel-relay', 'Retenu Relais', 'FRA', 'F', 'team'
union all select pg_temp.a('bel'), 'sel-bel', 'Retenu Belge', 'BEL', 'F', 'athlete';
insert into athlete_name_variants (athlete_id, name) values (pg_temp.a('F1'), 'Retenue Effe');
-- Players 1, 2 and 5 (blocked) picked F1; 1 and 5 picked M1; 2 picked F2.
insert into national_team_picks (competition_id, user_id, athlete_id)
select c.id, ('7f990000-0000-0000-0000-00000000000' || p.n)::uuid, pg_temp.a(p.who)
from competitions c,
     (values (1, 'F1'), (1, 'M1'), (2, 'F1'), (2, 'F2'), (5, 'F1'), (5, 'M1')) p(n, who)
where c.slug in ('sel-locked', 'sel-open');
update profiles set blocked_at = now() where id = '7f990000-0000-0000-0000-000000000005';

create function pg_temp.act_as(p_user int, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', '7f990000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated',
    'aal', p_aal)::text, true)
$$;
grant execute on function pg_temp.act_as(int, text) to authenticated;
create function pg_temp.today() returns date language sql stable as $$
  select (now() at time zone 'Europe/Paris')::date
$$;
grant execute on function pg_temp.today() to authenticated;
-- « F1+ » is a rare pick.
create function pg_temp.list(p_codes text[]) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', pg_temp.a(rtrim(c, '+')), 'rare', c like '%+',
    'points', case when c like '%+' then 3 else 1 end)), '[]')
  from unnest(p_codes) c
$$;
grant execute on function pg_temp.list(text[]) to authenticated;
create function pg_temp.publish(p_codes text[], p_absent text default null, p_percent int default null,
  p_game text default 'locked') returns void language sql as $$
  select admin_publish_national_selection('sel-' || p_game, pg_temp.today(), null,
    pg_temp.list(p_codes), case when p_absent is not null then pg_temp.a(p_absent) end, p_percent)
$$;
grant execute on function pg_temp.publish(text[], text, int, text) to authenticated;
create function pg_temp.announced() returns jsonb language sql as $$
  select my_national_team('sel-locked') -> 'announcement'
$$;
grant execute on function pg_temp.announced() to authenticated;
create function pg_temp.logged() returns int language sql security definer as $$
  select count(*)::int from admin_actions where action = 'set_national_selection'
$$;
grant execute on function pg_temp.logged() to authenticated;

-- Rights.
select ok(not has_function_privilege('anon', 'admin_national_selection(text)', 'execute'),
  'a visitor does not open the page');
select ok(not has_function_privilege('anon',
    'admin_publish_national_selection(text, date, date, jsonb, uuid, int)', 'execute'),
  'a visitor does not publish');
select ok(not has_function_privilege('authenticated', 'private.national_selection_state(uuid)',
    'execute'), 'the state is for the functions only');
select ok(not has_function_privilege('anon', 'admin_create_athletes(jsonb, text)', 'execute'),
  'a visitor creates no athlete');
select ok(not has_table_privilege(r, t, 'select, insert, update, delete'),
  r || ' does not touch ' || t)
from unnest(array['anon', 'authenticated']) r,
     unnest(array['national_team_selections', 'national_team_selected']) t;

set local role authenticated;
select pg_temp.act_as(1);
select throws_ok($$select admin_national_selection('sel-locked')$$, '42501', null,
  'a player does not open the page');
select throws_ok($$select pg_temp.publish('{F1}')$$, '42501', null, 'nor publish');
select throws_ok($$select * from national_team_selected$$, '42501', null, 'nor read the table');
select is(pg_temp.announced(), 'null', 'nothing is announced yet');
select pg_temp.act_as(4);
select throws_ok($$select admin_national_selection('sel-locked')$$, '42501', null,
  'an admin without a second factor does not open the page');
select throws_ok($$select pg_temp.publish('{F1}')$$, '42501', null, 'nor publish');
select throws_ok($$select admin_create_athletes('[{"index": 0, "name": "Lina Neuve",
    "country": "FRA", "gender": "F", "slug": "lina-neuve"}]', 'national_selection')$$, '42501', null,
  'nor create an athlete');

-- The page.
select pg_temp.act_as(4, 'aal2');
select is(admin_national_selection('sel-unpublished'), null, 'no page before the rules are published');
select throws_ok($$select admin_national_selection('sel-nowhere')$$, 'FT004', null,
  'an unknown competition is refused');
select is(admin_national_selection('sel-open') -> 'counts', 'null',
  'before the lock, even an admin reads no share');
select is((admin_national_selection('sel-locked') ->> 'players')::int, 2,
  'a blocked player does not count among the players');
select is((select jsonb_object_agg(c ->> 'name', c -> 'picks')
           from jsonb_array_elements(admin_national_selection('sel-locked') -> 'counts') c),
  '{"Retenu F1": 2, "Retenu M1": 1, "Retenu F2": 1}', 'nor in the shares');
select is((select f -> 'variants'
           from jsonb_array_elements(admin_national_selection('sel-locked') -> 'french') f
           where f ->> 'name' = 'Retenu F1'), '["Retenue Effe"]',
  'the French athletes come with their other spellings');
select is((select count(*) from jsonb_array_elements(admin_national_selection('sel-locked') -> 'french') f
           where f ->> 'name' like 'Retenu %')::int, 8, 'without the relay nor the Belgian');
select is(admin_national_selection('sel-locked') -> 'selection', 'null', 'nothing published yet');

-- What is refused.
select throws_ok($$select pg_temp.publish('{F1}', null, null, 'open')$$, 'FT123', null,
  'no selection while the players can pick');
select throws_ok($$select pg_temp.publish('{F1}', null, null, 'unpublished')$$, 'FT114', null,
  'nor without a published game');
select throws_ok($$select pg_temp.publish('{}')$$, 'FT125', null, 'an empty list is refused');
select throws_ok($$select pg_temp.publish('{F1,F1}')$$, 'FT125', null, 'an athlete twice is refused');
select throws_ok($$select pg_temp.publish('{F1,bel}')$$, 'FT125', null, 'a foreign athlete is refused');
select throws_ok($$select pg_temp.publish('{F1,relay}')$$, 'FT125', null, 'a relay team is refused');
select throws_ok($$select pg_temp.publish('{F1,nobody}')$$, 'FT125', null,
  'an unknown athlete is refused');
select throws_ok($$select admin_publish_national_selection('sel-locked', pg_temp.today(), null,
    jsonb_build_array(jsonb_build_object('id', pg_temp.a('F1'), 'rare', false, 'points', 50)),
    null, null)$$, '22023', null, 'points that are not those of the rules are refused');
select throws_ok($$select pg_temp.publish('{F1}', 'F1', 50)$$, '22023', null,
  'a selected athlete is not the great absent');
select throws_ok($$select pg_temp.publish('{F1}', 'F4', 50)$$, '22023', null,
  'nor an athlete nobody picked');
select throws_ok($$select pg_temp.publish('{F1}', 'M1', 101)$$, '22023', null,
  'a share above 100 % is refused');
select throws_ok($$select admin_publish_national_selection('sel-locked', pg_temp.today() + 1, null,
    pg_temp.list('{F1}'), null, null)$$, 'FT124', null, 'an announcement ahead is refused');
select throws_ok($$select admin_publish_national_selection('sel-locked', pg_temp.today() - 5, null,
    pg_temp.list('{F1}'), null, null)$$, 'FT124', null, 'so is one before the lock');
select throws_ok($$select admin_publish_national_selection('sel-locked', pg_temp.today(),
    pg_temp.today(), pg_temp.list('{F1}'), null, null)$$, 'FT124', null,
  'the next one comes after');

-- The first wave.
select lives_ok($$select pg_temp.publish('{F1,F3+}', 'M1', 50)$$, 'the selection is published');
select lives_ok($$select pg_temp.publish('{F3+,F1}', 'M1', 50)$$, 'and published again');
select is(pg_temp.logged(), 1, 'the same publication is one line of the Historique');
select pg_temp.act_as(1);
select is(pg_temp.announced() -> 'selected',
  jsonb_build_array(jsonb_build_object('id', pg_temp.a('F1'), 'points', 1, 'rare', false)),
  'a player reads the points of their own athletes only');
select is(pg_temp.announced() -> 'great_absent' ->> 'name', 'Retenu M1', 'and the great absent');
select is((pg_temp.announced() -> 'great_absent' ->> 'percent')::int, 50, 'with its share');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.announced()) k),
  array['announced_on', 'great_absent', 'next_on', 'selected'], 'and nothing else');

-- A second wave, then a correction.
select pg_temp.act_as(4, 'aal2');
select lives_ok($$select pg_temp.publish('{F1,F3+,M1}', 'F2', 50)$$, 'a wave is added');
select pg_temp.act_as(1);
select is(jsonb_array_length(pg_temp.announced() -> 'selected'), 2, 'the points follow');
select pg_temp.act_as(4, 'aal2');
select lives_ok($$select pg_temp.publish('{F1+,M1}', 'F2', 50)$$, 'a name is corrected');
select is(pg_temp.logged(), 3, 'each change is a line of the Historique');
reset role;
select is((select array_agg(jsonb_array_length(before -> 'athletes') || '>'
                            || jsonb_array_length(after -> 'athletes')
                            order by jsonb_array_length(before -> 'athletes'))
           from admin_actions where action = 'set_national_selection'),
  array['0>2', '2>3', '3>2'], 'with the names before and after');

select is((select before from admin_actions where action = 'set_national_selection'
           and before -> 'athletes' = '[]'), '{"athletes": [], "next_on": null}',
  'nothing before the first one');

-- A selected athlete is kept; a merge moves the selection and clears a great absent who goes.
select ok('predictions' = any (private.athlete_uses(pg_temp.a('F2'))),
  'a great absent is in use');
insert into athletes (id, slug, name, country_code, gender)
values (pg_temp.a('new'), 'sel-new', 'Retenue Neuve', 'FRA', 'F');
select is(private.athlete_uses(pg_temp.a('new')), '{}', 'a new athlete is not');
insert into national_team_selected
select competition_id, pg_temp.a('new'), false, 1 from national_team_selections;
select ok('predictions' = any (private.athlete_uses(pg_temp.a('new'))), 'a selected one is');
set local role authenticated;
select lives_ok($$select admin_merge_athlete(pg_temp.a('new'), pg_temp.a('F2'))$$,
  'a selected duplicate is merged into the great absent');
reset role;
select results_eq(
  $$select s.absent_id is null, exists (select 1 from national_team_selected
                                        where athlete_id = pg_temp.a('F2'))
    from national_team_selections s$$,
  $$values (true, true)$$, 'who is then selected, no longer absent');

select * from finish();
rollback;
