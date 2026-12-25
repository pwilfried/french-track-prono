-- pgTAP: the attacks of the v0.69 break check (#1498) the database pushes back: scale, joker values,
-- discipline rules and the emergency stop, by direct calls. What it let through has its own issues.
-- Players: 1 and 2, admin: 3. Rolled back at the end.
begin;
select plan(29);

create function pg_temp.u(p_n int) returns uuid language sql immutable as
  $$select ('c1498000-0000-0000-0000-00000000000' || p_n)::uuid$$;
create function pg_temp.act_as(p_n int, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_n),
    'role', 'authenticated', 'aal', p_aal)::text, true)$$;
create function pg_temp.scale(p_slug text, p_key text) returns numeric language sql as
  $$select value from competition_scale(p_slug) where key = p_key$$;
grant execute on function pg_temp.u(int), pg_temp.act_as(int, text), pg_temp.scale(text, text)
  to authenticated;

insert into auth.users (id, email)
select pg_temp.u(n), 'casse69-' || n || '@example.test' from generate_series(1, 3) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.u(n), 'Casse69 ' || n, now(), n = 3 from generate_series(1, 3) n;

-- « a » and « b » are under way at the same time, « next » locks tomorrow.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('c1498000-0000-0000-0001-000000000001', 'casse69-a', 'Casse 69 A', current_date - 1, current_date + 3),
  ('c1498000-0000-0000-0001-000000000002', 'casse69-b', 'Casse 69 B', current_date - 1, current_date + 3),
  ('c1498000-0000-0000-0001-000000000003', 'casse69-next', 'Casse 69 C', current_date + 1, current_date + 3);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select ('c1498000-0000-0000-0002-00000000000' || n)::uuid,
       ('c1498000-0000-0000-0001-00000000000' || c)::uuid, 'casse69-e' || n, '100 m', 'F', at, at
from (values (1, 1, now() - interval '3 hours'), (2, 1, now() + interval '3 hours'),
             (3, 2, now() - interval '3 hours'), (4, 3, now() + interval '1 day')) t(n, c, at);
-- The values every check starts from, saved long ago.
update scoring_rules set value = 3 where key = 'exact_slot';
update disciplines set tolerance = 0.05, chrono_margin = 0.1 where name = '100 m';
update scale_versions set saved_at = now() - interval '100 days';

-- A league of the two players: « Double » of 1 on a locked final with points, of 2 on an open one.
insert into leagues (id, name, owner_id, created_at)
values ('c1498000-0000-0000-0004-000000000001', 'Casse69', pg_temp.u(1), now() - interval '2 days');
insert into league_members (league_id, user_id, joined_at)
select 'c1498000-0000-0000-0004-000000000001', pg_temp.u(n), now() - interval '2 days'
from generate_series(1, 2) n on conflict (league_id, user_id) do update set joined_at = excluded.joined_at;
insert into league_competitions (league_id, competition_id, added_at)
values ('c1498000-0000-0000-0004-000000000001', 'c1498000-0000-0000-0001-000000000001', now() - interval '2 days');
insert into league_predictions (league_id, user_id, event_id)
values ('c1498000-0000-0000-0004-000000000001', pg_temp.u(1), 'c1498000-0000-0000-0002-000000000001');
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
values (pg_temp.u(1), 'c1498000-0000-0000-0001-000000000001', 'c1498000-0000-0000-0002-000000000001',
        'prediction', 7, 'podium', '{"jokers": {"double": 14}}');
insert into league_joker_plays (league_id, user_id, event_id, kind) values
  ('c1498000-0000-0000-0004-000000000001', pg_temp.u(1), 'c1498000-0000-0000-0002-000000000001', 'double'),
  ('c1498000-0000-0000-0004-000000000001', pg_temp.u(2), 'c1498000-0000-0000-0002-000000000002', 'double');
create function pg_temp.league_points() returns bigint language sql security definer as $$
  select points from private.league_member_points('c1498000-0000-0000-0004-000000000001')
  where user_id = pg_temp.u(1)$$;
create function pg_temp.let_the_stop_come() returns void language sql security definer as
  $$update joker_cuts set cut_at = now() where done_at is null$$;
create temp table lines (name text primary key, id uuid);
grant all on lines to authenticated;
grant execute on function pg_temp.league_points(), pg_temp.let_the_stop_come() to authenticated;

-- An admin who has not passed the second factor is nobody.
set local role authenticated;
select pg_temp.act_as(3, 'aal1');
select throws_ok($$select admin_set_scale('{"exact_slot": 4}')$$, '42501', null,
  'without the second factor, an admin sets no scale');
select throws_ok($$select admin_correct_scale('casse69-a', '{"exact_slot": 4}', 'Erreur', 'Titre', null)$$,
  '42501', null, 'nor corrects one');
select throws_ok($$select admin_set_discipline_rules('100 m', 0.1, 0.2)$$, '42501', null,
  'nor sets a discipline');
select throws_ok($$select admin_cut_joker('predictions', 'double', 'bug', 'T', 'S')$$, '42501', null,
  'nor stops a joker');
select throws_ok($$select admin_restore_joker('predictions', 'double')$$, '42501', null,
  'nor puts one back');

-- A player writes in none of the tables behind them.
select pg_temp.act_as(1);
select throws_ok($$insert into scale_versions (key, value) values ('exact_slot', 9)$$, '42501', null,
  'a player adds no version of the scale');
select throws_ok($$insert into joker_cuts (game, kind, reason, title, subtitle)
  values ('predictions', 'double', 'bug', 'T', 'S')$$, '42501', null, 'nor a stop');
select throws_ok($$update disciplines set tolerance = 5$$, '42501', null, 'nor changes a tolerance');

-- Every kind of value changed during a competition waits for the next one, undone or not.
select pg_temp.act_as(3);
insert into lines select 'scale', admin_set_scale(
  '{"exact_slot": 9, "joker_chrono": 30, "joker_mirror": 10, "joker_sabotage": 75, "joker_captain": 3}');
insert into lines select 'gaps', admin_set_discipline_rules('100 m', 0.5, 1);
select is((select array_agg(value order by key) from competition_scale('casse69-a')
           where key in ('exact_slot', 'joker_chrono', 'joker_mirror', 'joker_sabotage', 'joker_captain')),
  array[3, 2, 15, 5, 50]::numeric[], 'the competition under way keeps its points and its jokers');
select is(array[pg_temp.scale('casse69-a', 'tolerance:100 m'), pg_temp.scale('casse69-a', 'chrono_margin:100 m')],
  array[0.05, 0.1], 'and its gaps');
select is(array[pg_temp.scale('casse69-next', 'exact_slot'), pg_temp.scale('casse69-next', 'chrono_margin:100 m')],
  array[9, 1]::numeric[], 'the next one takes them');
select lives_ok($$select admin_undo_action((select id from lines where name = 'scale'))$$,
  'the change is undone during the competition');
select is(array[pg_temp.scale('casse69-a', 'exact_slot'), pg_temp.scale('casse69-next', 'exact_slot')],
  array[3, 3]::numeric[], 'which still moves nothing in the one under way');
select throws_ok($$select admin_undo_action((select id from lines where name = 'scale'))$$, 'FT069', null,
  'a second undo is refused');

-- A bad value among good ones, or a correction, reaches nothing else.
select throws_ok($$select admin_set_scale('{"exact_slot": 8, "joker_mirror": 11}')$$, '22023', null,
  'one value out of its bounds refuses them all');
select is((select value from scoring_rules where key = 'exact_slot'), 3::numeric, 'the good one too');
select lives_ok($$select admin_correct_scale('casse69-a', '{"exact_slot": 5}', 'Erreur', 'Titre', null)$$,
  'one competition is corrected');
select is(pg_temp.scale('casse69-b', 'exact_slot'), 3::numeric,
  'another under way at the same time does not move');
select throws_ok($$select admin_correct_scale('casse69-a', '{"tolerance:100 m": 5}', 'Erreur', 'Titre', null)$$,
  'FT007', null, 'a correction does not reach the gaps of a discipline by their key');

-- The stop: the points won stay, the card given back is not played again elsewhere.
select is(pg_temp.league_points(), 14::bigint, 'the double counts in the league');
select admin_cut_joker('predictions', 'double', 'bug', 'Titre', 'Texte');
select pg_temp.let_the_stop_come();
select is((select count(*) from admin_joker_cuts() c where admin_finish_joker_cut(c.id)), 1::bigint,
  'the joker is stopped');
select is(pg_temp.league_points(), 14::bigint, 'the points already won do not move');
select throws_ok($$select set_joker_active('predictions', 'double', true)$$, 'FT070', null,
  'turning it on does not go around the stop');
reset role;
select is((select array_agg(user_id) from league_joker_plays where kind = 'double'
           and league_id = 'c1498000-0000-0000-0004-000000000001'), array[pg_temp.u(1)],
  'only the card of the open final went back');
insert into league_predictions (league_id, user_id, event_id)
values ('c1498000-0000-0000-0004-000000000001', pg_temp.u(2), 'c1498000-0000-0000-0002-000000000002');
set local role authenticated;
select pg_temp.act_as(2);
select throws_ok($$select play_league_joker('c1498000-0000-0000-0004-000000000001',
  'c1498000-0000-0000-0002-000000000002', 'double')$$, 'FT045', null,
  'a member does not play the stopped card, by a direct call');
select lives_ok($$select play_league_joker('c1498000-0000-0000-0004-000000000001',
  'c1498000-0000-0000-0002-000000000002', 'safety_net')$$, 'another card is still played');
select throws_ok($$select play_league_joker('c1498000-0000-0000-0004-000000000001',
  'c1498000-0000-0000-0002-000000000002', 'double')$$, 'FT045', null,
  'nor swaps it for the stopped one');
reset role;
select is((select kind from league_joker_plays where user_id = pg_temp.u(2)
           and league_id = 'c1498000-0000-0000-0004-000000000001'), 'safety_net',
  'and the refusal does not cost the card on the final');
set local role authenticated;
select lives_ok($$select create_league('Casse69 publique', array['casse69-next'], true)$$,
  'a public league is still created');

select * from finish();
rollback;
