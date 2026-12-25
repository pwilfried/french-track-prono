-- pgTAP: the attacks of the v0.69.1 break check (#2553) the database pushes back, on the fixes of the
-- v0.69: scale of the first lock (#2548), hand of a private league (#2549), bounds of the scale
-- (#2550), stopped joker on a reopened final (#2551), mark saved before new bounds (#2552). What
-- the tests of these fixes already replay is not here. Players: 1 and 2, admin: 3. Rolled back.
begin;
select plan(47);

create function pg_temp.id(p_kind int, p_n int) returns uuid language sql immutable as
  $$select format('c2553000-0000-0000-000%s-%s', p_kind, lpad(p_n::text, 12, '0'))::uuid$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(0, p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)$$;
create temp table lines (name text primary key, id uuid);
grant all on lines to authenticated;
grant execute on function pg_temp.id(int, int), pg_temp.act_as(int) to authenticated;

insert into auth.users (id, email)
select pg_temp.id(0, n), 'casse691-' || n || '@example.test' from generate_series(1, 3) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id(0, n), 'Casse691 ' || n, now(), n = 3 from generate_series(1, 3) n;

-- 1. The scale of the first lock ------------------------------------------------------------------
-- All under way. « exact_slot » was 3, then 9 two hours ago: a first lock before that keeps 3.
insert into competitions (slug, name, starts_on, ends_on)
select 'c2553-' || s, s, current_date - 1, current_date + 5
from unnest(array['shift', 'forward', 'import', 'correct', 'empty']) s;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, c.slug || '-' || e.n, e.d, 'F', now() + e.at, now() + e.at
from (values ('shift', 1, '100 m', interval '-3 hours'), ('shift', 2, '200 m', '3 hours'),
             ('forward', 1, '100 m', '-1 hour'), ('forward', 2, '200 m', '3 hours'),
             ('import', 1, '100 m', '-1 hour'),
             ('correct', 1, '100 m', '-3 hours'),
             ('empty', 1, '100 m', '-3 hours')) as e (s, n, d, at)
join competitions c on c.slug = 'c2553-' || e.s;
-- Typed in time (#2565): time alone has passed since.
update events set lock_typed_late = false where slug like 'c2553-%';
update competitions set first_lock_at = null where slug like 'c2553-%';
update scoring_rules set value = 9 where key = 'exact_slot';
delete from scale_versions where key = 'exact_slot';
insert into scale_versions (key, value, saved_at) values
  ('exact_slot', 3, now() - interval '100 days'), ('exact_slot', 9, now() - interval '2 hours');
create function pg_temp.exact(p_slug text) returns numeric language sql as
  $$select value from competition_scale('c2553-' || p_slug) where key = 'exact_slot'$$;
grant execute on function pg_temp.exact(text) to authenticated;

set local role authenticated;
select pg_temp.act_as(3);
select admin_shift_competition_events('c2553-shift', 2);
select is(pg_temp.exact('shift'), 3::numeric, 'a competition put off as a whole keeps its scale');
select admin_shift_competition_events('c2553-shift', -4);
select is(pg_temp.exact('shift'), 3::numeric, 'and when it is brought forward again');

select admin_update_event('c2553-forward-2', 'final', now() - interval '5 hours', now() - interval '5 hours');
select is(pg_temp.exact('forward'), 9::numeric,
  'a later event brought forward before the first one changes nothing');

select admin_import_program('c2553-import', jsonb_build_array(jsonb_build_object(
  'new_slug', 'c2553-import-old', 'discipline', '200 m', 'gender', 'F',
  'starts_at', now() - interval '5 hours', 'lock_at', now() - interval '5 hours',
  'entries', '[]'::jsonb)), '[]');
insert into lines select 'import', id from admin_actions
where payload ->> 'action' = 'import_program' and payload ->> 'competition' = 'c2553-import';
select is(pg_temp.exact('import'), 9::numeric, 'nor does an older event imported');
select lives_ok($$select admin_undo_action((select id from lines where name = 'import'))$$,
  'the import is undone');
select is(pg_temp.exact('import'), 9::numeric, 'nor does its undo');

select admin_correct_scale('c2553-correct', '{"exact_slot": 5}', 'Erreur', 'Titre', null);
select admin_update_event('c2553-correct-1', 'final', now() + interval '1 day',
  now() + interval '1 day', true, 'Orage');
select is(pg_temp.exact('correct'), 5::numeric, 'a correction stays when the first event is put off');
select admin_delete_event('c2553-correct-1');
select is(pg_temp.exact('correct'), 5::numeric, 'and when it is deleted');

select admin_delete_event('c2553-empty-1');
select admin_add_event('c2553-empty', 'c2553-empty-2', '200 m', 'F', 'final',
  now() + interval '1 day', now() + interval '1 day');
select is(pg_temp.exact('empty'), 3::numeric,
  'its only event deleted then another added: the scale of the first lock still');
update competitions set first_lock_at = null where slug = 'c2553-empty';
select isnt((select first_lock_at from competitions where slug = 'c2553-empty'), null,
  'not even an admin takes the first lock away by a direct call');

-- 2. The hand of a private league -------------------------------------------------------------------
reset role;
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.id(1, n), 'c2553-main-' || n, 'Main ' || n, current_date + 30 + 7 * n, current_date + 30 + 7 * n
from generate_series(1, 6) n;
insert into manager_competitions (competition_id) select pg_temp.id(1, n) from generate_series(1, 6) n;
create function pg_temp.leave_on(p_jokers text[]) returns void language sql security definer as $$
  update jokers set active = kind = any(p_jokers) where active is distinct from (kind = any(p_jokers))$$;
create function pg_temp.hand(p_name text) returns text[] language sql security definer as $$
  select coalesce(array_agg(kind order by kind), '{}') from league_jokers
  where league_id = (select id from lines where name = p_name)$$;
create function pg_temp.pronos(p_name text, p_jokers text[], p_public boolean default false)
returns void language sql as $$
  insert into lines select p_name, league_id
  from create_league('Casse 691', array['c2553-main-1'], p_public, '{}', p_jokers)$$;
grant execute on function pg_temp.leave_on(text[]), pg_temp.hand(text),
  pg_temp.pronos(text, text[], boolean) to authenticated;

set local role authenticated;
select pg_temp.act_as(1);
select pg_temp.leave_on(array['double', 'spy', 'mirror', 'chrono', 'captain']);
select throws_ok($$select pg_temp.pronos('x', array['double', 'spy', 'mirror'])$$, 'FT087', null,
  'with 4 jokers on, 3 cards are refused');
select throws_ok($$select pg_temp.pronos('x', array['double', 'spy', 'mirror', null])$$, 'FT087', null,
  'an empty card does not make up the hand');
select throws_ok($$select pg_temp.pronos('x', array['double', 'spy', 'mirror', 'chrono', 'chrono'])$$,
  'FT087', null, 'nor is a card given twice');
select lives_ok($$select pg_temp.pronos('four', array['chrono', 'mirror', 'spy', 'double'])$$,
  'with 4 jokers on, the 4 are accepted');
select pg_temp.leave_on(array['spy', 'captain']);
select lives_ok($$select pg_temp.pronos('one', null)$$, 'with 1 joker on, a league is created');
select is(pg_temp.hand('one'), array['spy'], 'with that one');
select lives_ok($$insert into lines select 'm-one', create_manager_league('Casse 691', false,
  (select array_agg(pg_temp.id(1, n)) from generate_series(1, 6) n), 4, null)$$,
  'Manager: with 1 joker on, a league is created');
select pg_temp.leave_on('{}');
select lives_ok($$select pg_temp.pronos('public', null, true)$$,
  'with no joker on, a public league is created too');
select is(pg_temp.hand('public'), '{}'::text[], 'without a card');
select lives_ok($$select pg_temp.pronos('none', null)$$, 'so is a private one');

-- Jokers put back: the leagues made meanwhile keep their hand until the creator changes it.
select pg_temp.leave_on(array['double', 'spy', 'mirror', 'chrono', 'cocorico', 'outsider',
                              'captain', 'scout']);
select is(pg_temp.hand('none'), '{}'::text[], 'jokers put back do not enter a league by themselves');
select throws_ok($$select set_league_jokers((select id from lines where name = 'four'),
  array['chrono', 'mirror', 'spy', 'double'])$$, 'FT087', null,
  'with 6 jokers on again, a hand of 4 is no longer saved');
select lives_ok($$select set_league_jokers((select id from lines where name = 'none'),
  array['chrono', 'mirror', 'spy', 'double', 'cocorico'])$$, 'a league without a card takes 5');
select throws_ok($$select set_manager_league_jokers((select id from lines where name = 'm-one'),
  array['captain'])$$, 'FT087', null, 'Manager: with 2 jokers on, a hand of 1 is no longer saved');
select pg_temp.act_as(2);
select throws_ok($$select set_league_jokers((select id from lines where name = 'four'), '{}')$$, '42501',
  null, 'another player does not empty the hand of a league');

-- 3. The bounds of the scale ------------------------------------------------------------------------
reset role;
-- Before v0.69.1, an admin saved 1000 points for the podium, then 5: the undo would put 1000 back.
insert into admin_actions (id, admin_id, action, payload, before, after, reversible) values
  (pg_temp.id(2, 1), pg_temp.id(0, 3), 'set_rule', '{"rules": {"perfect_podium": 5, "mark_near": 1}}',
   '{"perfect_podium": 1000, "mark_near": 2}', '{"perfect_podium": 5, "mark_near": 1}', true);
update scoring_rules set value = 5 where key = 'perfect_podium';
update scoring_rules set value = 1 where key = 'mark_near';
set local role authenticated;
select pg_temp.act_as(3);
select throws_ok(format('select admin_undo_action(%L)', pg_temp.id(2, 1)), '22023', null,
  'the undo of an old change does not bring back a value out of its bounds');
select results_eq($$select key, value from scoring_rules where key in ('perfect_podium', 'mark_near') order by key$$,
  $$values ('mark_near', 1::numeric), ('perfect_podium', 5::numeric)$$, 'nor half of the change');
select throws_ok($$select admin_correct_scale('c2553-empty', '{"exact_slot": 4, "wrong_place": 6}',
  'Erreur', 'Correction 2553', null)$$, '22023', null, 'one bad value refuses the whole correction');
select is(pg_temp.exact('empty'), 3::numeric, 'the good one does not reach the competition');
select is((select count(*) from announcements where title = 'Correction 2553'), 0::bigint,
  'and nothing is announced');
update scoring_rules set max_value = 1000000;
select is((select max(max_value) from scoring_rules where key = 'exact_slot'), 10::numeric,
  'an admin does not move the bounds by a direct call');

-- 4. A stopped joker, a reopened final, then the joker put back -------------------------------------
reset role;
update jokers set active = true;
insert into competitions (id, slug, name, starts_on, ends_on)
values (pg_temp.id(1, 10), 'c2553-stop', 'Stop', current_date - 1, current_date + 5);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.id(3, n), pg_temp.id(1, 10), 'c2553-stop-' || n, n || '00 m', 'F',
       now() - interval '1 hour', now() - interval '1 hour' from unnest(array[1, 2, 4]) n;
insert into leagues (id, name, owner_id, created_at)
values (pg_temp.id(4, 1), 'Stop 691', pg_temp.id(0, 1), now() - interval '2 days');
insert into league_members (league_id, user_id, joined_at)
select pg_temp.id(4, 1), pg_temp.id(0, n), now() - interval '2 days' from generate_series(1, 2) n
on conflict (league_id, user_id) do update set joined_at = excluded.joined_at;
insert into league_competitions (league_id, competition_id, added_at)
values (pg_temp.id(4, 1), pg_temp.id(1, 10), now() - interval '2 days');
insert into league_predictions (league_id, user_id, event_id)
select pg_temp.id(4, 1), pg_temp.id(0, u), pg_temp.id(3, e)
from generate_series(1, 2) u, unnest(array[1, 2, 4]) e;
insert into league_joker_plays (league_id, user_id, event_id, kind) values
  (pg_temp.id(4, 1), pg_temp.id(0, 1), pg_temp.id(3, 1), 'double'),
  (pg_temp.id(4, 1), pg_temp.id(0, 2), pg_temp.id(3, 2), 'double');
create function pg_temp.doubles() returns int[] language sql security definer as $$
  select coalesce(array_agg(right(event_id::text, 1)::int order by event_id), '{}')
  from league_joker_plays where kind = 'double' and league_id = pg_temp.id(4, 1)$$;
create function pg_temp.let_the_stop_come() returns void language sql security definer as
  $$update joker_cuts set cut_at = now() where done_at is null and cancelled_at is null$$;
grant execute on function pg_temp.doubles(), pg_temp.let_the_stop_come() to authenticated;
create function pg_temp.reopen(p_n int) returns void language sql as $$
  select admin_update_event('c2553-stop-' || p_n, 'final', now() + interval '1 day',
                            now() + interval '1 day', true, 'Orage')$$;
create function pg_temp.play_double(p_n int) returns void language sql as
  $$select play_league_joker(pg_temp.id(4, 1), pg_temp.id(3, p_n), 'double')$$;
grant execute on function pg_temp.reopen(int), pg_temp.play_double(int) to authenticated;

set local role authenticated;
select pg_temp.act_as(3);
select admin_cut_joker('predictions', 'double', 'bug', 'Titre', 'Texte');
select pg_temp.reopen(1);
select is(pg_temp.doubles(), array[1, 2], 'a final reopened while the stop waits keeps its card');
select pg_temp.let_the_stop_come();
select admin_finish_joker_cut(c.id) from admin_joker_cuts() c;
select is(pg_temp.doubles(), array[2], 'which goes back when the stop comes');
select pg_temp.act_as(1);
select throws_ok($$select pg_temp.play_double(1)$$, 'FT045', null, 'it is not played again on the reopened final');
select pg_temp.act_as(3);
select pg_temp.reopen(2);
select pg_temp.reopen(4);
select is(pg_temp.doubles(), '{}'::int[], 'the final reopened after the stop gives its card back');
select is((select cards from admin_joker_cuts()), 2, 'each card is counted once');
select admin_restore_joker('predictions', 'double');
select is(pg_temp.doubles(), '{}'::int[], 'the joker put back does not put the cards down again');
select pg_temp.act_as(1);
select lives_ok($$select pg_temp.play_double(4)$$, 'the player plays the card given back, on another final');
select throws_ok($$select pg_temp.play_double(1)$$, 'FT045', null, 'once, not twice');
select pg_temp.act_as(3);
select admin_update_event('c2553-stop-4', 'final', now() + interval '2 days', now() + interval '2 days');
select is(pg_temp.doubles(), array[4], 'after the return, a final that moves keeps its card');

-- 5. Bounds of a discipline tightened between two saves ---------------------------------------------
reset role;
insert into disciplines (name, family, unit, lower_is_better, tolerance)
values ('T2553 haies', 'hurdles', 'time', true, 0.05);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.id(5, n), 't2553-' || n, 'Athlete ' || n, 'FRA', 'F' from generate_series(1, 4) n;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.id(3, n), pg_temp.id(1, 1), 't2553-' || n, 'T2553 haies', case n when 5 then 'F' else 'M' end,
       now() + interval '2 days', now() + interval '2 days' from generate_series(5, 6) n;
insert into entries (event_id, athlete_id)
select pg_temp.id(3, e), pg_temp.id(5, a) from generate_series(5, 6) e, generate_series(1, 4) a;
insert into league_competitions (league_id, competition_id) values (pg_temp.id(4, 1), pg_temp.id(1, 1));
create function pg_temp.bound(p_max numeric) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(3);
  perform admin_set_discipline_rules('T2553 haies', 0.05, 0.1, false, 45, p_max);
  perform pg_temp.act_as(1);
end $$;
grant execute on function pg_temp.bound(numeric) to authenticated;
set local role authenticated;
select pg_temp.act_as(1);
insert into predictions (user_id, event_id, p1, p2, p3, m1, m2)
values (pg_temp.id(0, 1), pg_temp.id(3, 5), pg_temp.id(5, 1), pg_temp.id(5, 2), pg_temp.id(5, 3), 80, 70);
select pg_temp.bound(75);
select lives_ok($$update predictions set m2 = 65, p3 = pg_temp.id(5, 4) where event_id = pg_temp.id(3, 5)$$,
  'one mark changes, the other saved before the bounds stays');
select pg_temp.bound(60);
select lives_ok($$update predictions set p1 = p2, p2 = p1, m1 = m2, m2 = m1 where event_id = pg_temp.id(3, 5)$$,
  'tightened twice: both marks follow their athletes');
select throws_ok($$update predictions set m1 = 70 where event_id = pg_temp.id(3, 5)$$, 'FT031', null,
  'the mark before the last one does not come back');
select throws_ok($$update predictions set m1 = m2, m2 = m1 where event_id = pg_temp.id(3, 5)$$, 'FT031', null,
  'nor do two athletes swap their old marks');
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3, m1) values (pg_temp.id(0, 1),
  pg_temp.id(3, 6), pg_temp.id(5, 1), pg_temp.id(5, 2), pg_temp.id(5, 3), 80)$$, 'FT031', null,
  'an old mark does not serve on another event');
update predictions set m2 = null where event_id = pg_temp.id(3, 5);
select throws_ok($$update predictions set m2 = 80 where event_id = pg_temp.id(3, 5)$$, 'FT031', null,
  'nor once it has been taken away');
select pg_temp.bound(90);
select lives_ok($$update predictions set m2 = 80 where event_id = pg_temp.id(3, 5)$$,
  'with wider bounds, it is plausible again');

select * from finish();
rollback;
