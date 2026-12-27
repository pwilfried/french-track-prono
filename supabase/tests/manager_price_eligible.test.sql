-- pgTAP (#2520): the suggested prices skip an athlete who never ran a Diamond League, a
-- championship or a Tour Gold; a French championship or another meeting is not enough. The admin
-- still prices them by hand. Rolled back at the end.
begin;
select plan(17);

insert into auth.users (id, email) values
  ('dede2520-0000-0000-0000-000000000001', 'eligible-admin@example.test'),
  ('dede2520-0000-0000-0000-000000000002', 'eligible-player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('dede2520-0000-0000-0000-000000000001', 'Admin Eligible', now(), true),
  ('dede2520-0000-0000-0000-000000000002', 'Joueur Eligible', now(), false);

-- One athlete per case; none has a main discipline, the rule does not need one.
insert into athletes (id, slug, name, country_code, gender)
select ('dede2520-0000-0000-0000-0000000000' || v.n)::uuid, 'eligible-' || v.slug,
       'Fictive ' || v.slug, 'FRA', 'F'
from (values ('a1', 'diamond'), ('a2', 'championship'), ('a3', 'gold'), ('a4', 'france'),
             ('a5', 'other'), ('a6', 'none'), ('a7', 'game'), ('a8', 'draft'),
             ('a9', 'last-season-game'), ('b1', 'corrected-away'), ('b2', 'corrected-in'),
             ('b3', 'next-season')) v(n, slug);
create temp table yr as select season_of(private.paris_today()) as now;

insert into race_history_meetings (id, name, held_on, race_level, source_kind)
select ('dede2520-0000-0000-0000-0000000000' || v.n)::uuid, 'Eligible ' || v.lvl,
       make_date(yr.now - 4, 6, 1), v.lvl, 'results'
from yr, (values ('e1', 'diamond_league'), ('e2', 'championship'), ('e3', 'tour_gold'),
                 ('e4', 'france_elite'), ('e5', 'other')) v(n, lvl);
insert into race_history_entries (meeting_id, athlete_id, event)
select ('dede2520-0000-0000-0000-0000000000' || v.m)::uuid,
       ('dede2520-0000-0000-0000-0000000000' || v.a)::uuid, '100m Women'
from (values ('e1', 'a1'), ('e2', 'a2'), ('e3', 'a3'), ('e4', 'a4'), ('e5', 'a5'),
             ('e1', 'b1')) v(m, a);
-- The admin's correction of a count: one race taken away, one added.
insert into athlete_race_adjustments (athlete_id, season, race_level, delta)
select 'dede2520-0000-0000-0000-0000000000b1'::uuid, now - 4, 'diamond_league', -1 from yr
union all
select 'dede2520-0000-0000-0000-0000000000b2'::uuid, now - 1, 'championship', 1 from yr;

insert into competitions (id, slug, name, starts_on, ends_on, race_level, is_draft)
select ('dede2520-0000-0000-0000-0000000000' || v.n)::uuid, 'eligible-' || v.n, 'Eligible ' || v.n,
       make_date(yr.now + v.shift, 6, 1), make_date(yr.now + v.shift, 6, 1), 'diamond_league',
       v.draft
from yr, (values ('c1', 0, false), ('c2', 0, true), ('c3', -1, false),
                 ('c4', 1, false)) v(n, shift, draft);
insert into competition_athletes (competition_id, athlete_id) values
  ('dede2520-0000-0000-0000-0000000000c1', 'dede2520-0000-0000-0000-0000000000a7'),
  ('dede2520-0000-0000-0000-0000000000c2', 'dede2520-0000-0000-0000-0000000000a8'),
  ('dede2520-0000-0000-0000-0000000000c3', 'dede2520-0000-0000-0000-0000000000a9'),
  ('dede2520-0000-0000-0000-0000000000c4', 'dede2520-0000-0000-0000-0000000000b3');

create function pg_temp.everyone(p_price int) returns jsonb language sql security definer as $$
  select jsonb_agg(jsonb_build_object('athlete', id, 'price', p_price))
  from public.athletes where slug like 'eligible-%'
$$;
grant execute on function pg_temp.everyone(int) to authenticated;

select ok(not has_function_privilege('anon', 'admin_manager_price_eligible_athletes()', 'execute'),
  'a visitor cannot call the list of the eligible athletes');
select ok(not has_function_privilege('authenticated',
    'private.manager_price_eligible_athletes()', 'execute'),
  'the shared rule is not callable directly');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"dede2520-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select * from admin_manager_price_eligible_athletes()$$,
  '42501', null, 'a player cannot read the eligible athletes');

select set_config('request.jwt.claims',
  '{"sub":"dede2520-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select results_eq(
  $$select a.slug from admin_manager_price_eligible_athletes() e
    join athletes a on a.id = e.athlete_id where a.slug like 'eligible-%' order by a.slug$$,
  $$values ('eligible-championship'), ('eligible-corrected-in'), ('eligible-diamond'),
           ('eligible-game'), ('eligible-gold'), ('eligible-last-season-game')$$,
  'a Diamond League, a championship or a Tour Gold, past or of this season, makes eligible');

-- « Appliquer les prix suggérés », whatever the caller sends.
select results_eq($$select updated, frozen from admin_apply_manager_prices(pg_temp.everyone(9))$$,
  $$values (6, 0)$$, 'the bulk apply prices the eligible athletes only');
select is((select manager_price from athletes where slug = 'eligible-diamond'), 9,
  'an athlete who ran a Diamond League gets the price');
select is((select manager_price from athletes where slug = 'eligible-france'), null,
  'a French championship is not enough');
select is((select manager_price from athletes where slug = 'eligible-other'), null,
  'another meeting is not enough');
select is((select manager_price from athletes where slug = 'eligible-none'), null,
  'an athlete without a race gets no price');
select is((select manager_price from athletes where slug = 'eligible-draft'), null,
  'a draft competition does not count');
select is(
  (select jsonb_array_length(payload) from admin_actions
   where action = 'apply_manager_prices' order by at desc limit 1),
  6, 'the Historique lists the prices written only');

-- « Appliquer les prix proposés » of the athlete list follows the same rule.
select is((select applied from admin_apply_proposed_prices(pg_temp.everyone(7))), 0,
  'the proposed prices skip them too');

-- By hand, on the athlete page: always allowed, and kept by the next bulk apply.
select lives_ok($$select admin_set_athlete_price('dede2520-0000-0000-0000-0000000000a4', 3)$$,
  'the admin prices one of them by hand');
select is((select updated from admin_apply_manager_prices(pg_temp.everyone(9))), 0,
  'the next bulk apply changes nothing');
select is((select manager_price from athletes where slug = 'eligible-france'), 3,
  'and the price typed by hand stays');

-- The first Diamond League: eligible with no other action.
reset role;
insert into competition_athletes (competition_id, athlete_id) values
  ('dede2520-0000-0000-0000-0000000000c1', 'dede2520-0000-0000-0000-0000000000a6');
set local role authenticated;
select is((select updated from admin_apply_manager_prices(pg_temp.everyone(9))), 1,
  'the first Diamond League makes an athlete eligible');
select is((select manager_price from athletes where slug = 'eligible-none'), 9,
  'and they get their price');

select * from finish();
rollback;
