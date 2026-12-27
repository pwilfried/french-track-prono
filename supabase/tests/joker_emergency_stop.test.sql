-- pgTAP: « Couper partout », the emergency stop of a joker (#2378), in the prediction leagues and in
-- the Manager: 10 seconds to cancel it, the cards not locked given back, the locked ones kept, the
-- public leagues still created, the joker put back in the leagues that had it and nowhere else.
-- Players and admins: 1 owner of the leagues, 2 member, 9 admin. Rolled back at the end.
begin;
select plan(66);

create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c2378000-0000-0000-000' || p_kind || '-00000000000' || p_n)::uuid
$$;
insert into auth.users (id, email)
select pg_temp.id('0', n), 'stop2378-' || n || '@example.test' from unnest(array[1, 2, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id('0', n), 'Stop2378 ' || n, now(), n = 9 from unnest(array[1, 2, 9]) n;

-- Competitions: 1 open, 2 locked an hour ago. One event each.
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.id('1', n), 'stop2378-' || n, 'Stop 2378 ' || n, current_date + 1, current_date + 2
from generate_series(1, 2) n;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.id('2', n), pg_temp.id('1', n), 'stop2378-e' || n, '100 m', 'F', at, at
from (values (1, now() + interval '1 day'), (2, now() - interval '1 hour')) as t(n, at);

-- League 1 has every joker, league 2 everything but « Double ». Both private.
insert into leagues (id, name, owner_id, created_at)
select pg_temp.id('3', n), 'Stop 2378 ' || n, pg_temp.id('0', 1), now() - interval '2 days'
from generate_series(1, 2) n;
delete from league_jokers where league_id = pg_temp.id('3', 2) and kind = 'double';
insert into league_members (league_id, user_id)
select pg_temp.id('3', l), pg_temp.id('0', u)
from generate_series(1, 2) l, generate_series(1, 2) u;
insert into league_competitions (league_id, competition_id, added_at)
values (pg_temp.id('3', 1), pg_temp.id('1', 1), now() - interval '2 days');
-- « Double »: player 1 on the open event, player 2 on the locked one. « Filet » on the open one.
insert into league_joker_plays (league_id, user_id, event_id, kind) values
  (pg_temp.id('3', 1), pg_temp.id('0', 1), pg_temp.id('2', 1), 'double'),
  (pg_temp.id('3', 1), pg_temp.id('0', 2), pg_temp.id('2', 2), 'double'),
  (pg_temp.id('3', 1), pg_temp.id('0', 2), pg_temp.id('2', 1), 'safety_net');

-- A Manager league with every joker: « Scout » on the open matchday and on the locked one.
insert into manager_leagues (id, name, owner_id, rules, competition_ids)
values (pg_temp.id('4', 1), 'Stop 2378', pg_temp.id('0', 1), '{}',
        array[pg_temp.id('1', 1), pg_temp.id('1', 2)]);
insert into manager_members (league_id, user_id)
select pg_temp.id('4', 1), pg_temp.id('0', u) from generate_series(1, 2) u;
insert into manager_joker_plays (league_id, user_id, competition_id, kind) values
  (pg_temp.id('4', 1), pg_temp.id('0', 1), pg_temp.id('1', 1), 'scout'),
  (pg_temp.id('4', 1), pg_temp.id('0', 2), pg_temp.id('1', 2), 'scout'),
  (pg_temp.id('4', 1), pg_temp.id('0', 2), pg_temp.id('1', 1), 'coaching');

create function pg_temp.as_user(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('0', p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- What only the database sees: whose cards of a joker are still down, the last stop of a joker.
create function pg_temp.cards(p_kind text) returns int[] language sql security definer as $$
  select coalesce(array_agg(n order by n), '{}') from (
    select right(user_id::text, 1)::int as n from league_joker_plays
    where kind = p_kind and league_id = pg_temp.id('3', 1)
    union all
    select right(user_id::text, 1)::int from manager_joker_plays
    where kind = p_kind and league_id = pg_temp.id('4', 1)) x
$$;
create function pg_temp.stop(p_kind text) returns uuid language sql security definer as $$
  select id from joker_cuts where kind = p_kind order by cancelled_at nulls first limit 1
$$;
-- The 10 seconds go by.
create function pg_temp.wait(p_kind text) returns void language sql security definer as $$
  update joker_cuts set cut_at = now() where id = pg_temp.stop(p_kind)
$$;
create function pg_temp.line(p_action text) returns jsonb language sql security definer as $$
  select jsonb_build_object('admin', admin_id, 'reason', reason, 'before', before, 'after', after,
                            'undo', reversible)
  from admin_actions where action = p_action
    and coalesce(after ? 'double', false) order by at desc limit 1
$$;
create temp table made (name text primary key, league uuid);
grant all on made to authenticated;
grant execute on function pg_temp.id(text, int), pg_temp.as_user(int), pg_temp.cards(text),
  pg_temp.stop(text), pg_temp.wait(text), pg_temp.line(text) to authenticated;
create temp table stamp as select kind, activated_at from jokers where kind in ('double', 'scout');
grant select on stamp to authenticated;

-- Rights --------------------------------------------------------------------------------------------
select is((select count(*)::int from pg_proc p
           where p.proname in ('admin_cut_joker', 'admin_cancel_joker_cut', 'admin_finish_joker_cut',
                               'admin_restore_joker', 'admin_joker_cuts')
             and not has_function_privilege('anon', p.oid, 'execute')), 5,
  'a visitor calls none of the five functions');
select is((select count(*)::int from pg_proc p
           where p.proname in ('apply_joker_cuts', 'open_joker_cards', 'joker_is_cut',
                               'refuse_inactive_joker', 'refuse_inactive_manager_joker')
             and not has_function_privilege('authenticated', p.oid, 'execute')), 5,
  'a player calls none of the private ones');
set local role authenticated;
select pg_temp.as_user(1);
select throws_ok($$select admin_cut_joker('predictions', 'double', 'bug', 'T', 'S')$$, '42501', null,
  'a player cannot stop a joker, even by a direct call');
select throws_ok($$select admin_restore_joker('predictions', 'double')$$, '42501', null,
  'a player cannot put a joker back');
select throws_ok($$select admin_cancel_joker_cut(gen_random_uuid())$$, '42501', null,
  'a player cannot cancel a stop');
select throws_ok($$select admin_finish_joker_cut(gen_random_uuid())$$, '42501', null,
  'a player cannot hurry a stop');
select throws_ok($$select * from admin_joker_cuts()$$, '42501', null,
  'a player cannot read the stops');
select throws_ok($$select * from joker_cuts$$, '42501', null, 'the table is closed to players');

-- Asking --------------------------------------------------------------------------------------------
select pg_temp.as_user(9);
select throws_ok($$select admin_cut_joker('predictions', 'double', null, 'T', 'S')$$, '22023', null,
  'a stop needs a reason');
select throws_ok($$select admin_cut_joker('predictions', 'double', 'nope', 'T', 'S')$$, '22023', null,
  'the reason is one of the three');
select throws_ok($$select admin_cut_joker('predictions', 'double', 'bug', ' ', 'S')$$, '22023', null,
  'a stop needs what the players will read');
select throws_ok($$select admin_cut_joker('predictions', 'scout', 'bug', 'T', 'S')$$, 'P0002', null,
  'a joker of the other game is unknown');
select lives_ok($$select admin_cut_joker('predictions', 'double', 'bug', 'Double retiré', 'Un bug')$$,
  'an admin asks for the stop of a joker');
select throws_ok($$select admin_cut_joker('predictions', 'double', 'other', 'T', 'S')$$, 'FT127', null,
  'a second stop of the same joker is refused');
select results_eq($$select game, kind, reason, seconds, done, cards from admin_joker_cuts()$$,
  $$values ('predictions', 'double', 'bug', 10, false, 1)$$,
  'it waits 10 seconds, and says the one card it will give back');

-- Too early, then cancelled -----------------------------------------------------------------------
select is(admin_finish_joker_cut(pg_temp.stop('double')), false,
  'the server waits for the 10 seconds, even on a direct call');
reset role;
select is(private.apply_joker_cuts(), 0::bigint, '…the cron job too');
set local role authenticated;
select ok((select active from jokers where kind = 'double'), 'nothing is stopped meanwhile');
select is(admin_cancel_joker_cut(pg_temp.stop('double')), true, 'the stop is cancelled in time');
select is_empty($$select * from admin_joker_cuts()$$, 'nothing waits any more');
select is(pg_temp.line('cancel_joker_cut'),
  jsonb_build_object('admin', pg_temp.id('0', 9), 'reason', 'bug', 'before', '{"double": true}'::jsonb,
                     'after', '{"double": true}'::jsonb, 'undo', false),
  'the history has the cancelled stop, with its reason');
select pg_temp.wait('double');
select is(admin_finish_joker_cut(pg_temp.stop('double')), false, 'a cancelled stop never happens');
select is(pg_temp.cards('double'), array[1, 2], 'every card is still down');

-- Stopped -------------------------------------------------------------------------------------------
select admin_cut_joker('predictions', 'double', 'bug', ' Double retiré ', 'Un bug dans le calcul');
select pg_temp.wait('double');
select is(admin_cancel_joker_cut(pg_temp.stop('double')), false,
  'past the 10 seconds it is too late to cancel');
select is(admin_finish_joker_cut(pg_temp.stop('double')), true, 'the joker is stopped');
select is(admin_finish_joker_cut(pg_temp.stop('double')), true, 'asking twice changes nothing');
select ok(not (select active from jokers where kind = 'double'), 'the catalogue has it off');
select is(pg_temp.cards('double'), array[2],
  'the card not locked goes back to its player, the one on a locked event stays');
select is(pg_temp.cards('safety_net'), array[2], 'the other jokers do not move');
select is((select count(*)::int from league_jokers
           where kind = 'double' and league_id in (pg_temp.id('3', 1), pg_temp.id('3', 2))), 1,
  'the league keeps its row, so the points of the locked card');
select results_eq($$select reason, seconds, done, cards from admin_joker_cuts()$$,
  $$values ('bug', 0, true, 1)$$, 'the page of the joker reads the stop and the card given back');
select is(pg_temp.line('cut_joker'),
  jsonb_build_object('admin', pg_temp.id('0', 9), 'reason', 'bug', 'before', '{"double": true}'::jsonb,
                     'after', '{"double": false}'::jsonb, 'undo', false),
  'the history has the stop, who asked and why');
select throws_ok($$select admin_cut_joker('predictions', 'double', 'bug', 'T', 'S')$$, 'FT127', null,
  'a joker already off is not stopped again');
select throws_ok($$select set_joker_active('predictions', 'double', true)$$, 'FT070', null,
  'a joker stopped is not turned on as a new one');

-- For the players ---------------------------------------------------------------------------------
select pg_temp.as_user(1);
select results_eq($$select title, subtitle, link from announcements where kind = 'joker'$$,
  $$values ('Double retiré', 'Un bug dans le calcul', '/regles')$$, 'the players are told why');
select is((select array_agg(kind order by kind) from league_jokers
           where league_id = pg_temp.id('3', 1)),
  array['all_or_nothing', 'chrono', 'cocorico', 'mirror', 'outsider', 'sabotage', 'safety_net', 'spy'],
  'the hand of the league has one card less, none instead');
select is('double' = any (league_invite_jokers((select invite_code from leagues
                                                where id = pg_temp.id('3', 1)))), false,
  'nor is it shown before joining');
reset role;
select throws_ok($$insert into league_joker_plays (league_id, user_id, event_id, kind)
  values (pg_temp.id('3', 1), pg_temp.id('0', 1), pg_temp.id('2', 1), 'double')$$, 'FT045', null,
  'the database refuses the card put down again');
set local role authenticated;
select throws_ok($$select set_league_jokers(pg_temp.id('3', 1),
  array['double', 'spy', 'mirror', 'chrono', 'outsider'])$$, 'FT087', null,
  'the creator of a private league cannot keep it when picking the cards again');
select lives_ok($$select set_league_jokers(pg_temp.id('3', 2),
  array['safety_net', 'spy', 'mirror', 'chrono', 'outsider'])$$, '…but swaps it for another');

-- Public leagues, with a card of their fixed set stopped (#2389) ------------------------------------
select pg_temp.as_user(9);
select admin_cut_joker('predictions', 'spy', 'too_strong', 'Espion retiré', 'Trop fort');
select admin_cut_joker('manager', 'scout', 'other', 'Scout retiré', 'Retiré');
select pg_temp.wait('spy');
select pg_temp.wait('scout');
reset role;
select is(private.cron_run('joker-cuts'), 'done', 'the cron job runs');
select is((select array_agg(kind order by kind) from joker_cuts where done_at is not null),
  array['double', 'scout', 'spy'], 'it applies the stops of a page closed too soon');
select is((select array_agg(distinct admin_id) from admin_actions
           where action = 'cut_joker' and after ?| array['spy', 'scout']),
  array[pg_temp.id('0', 9)], '…in the name of the admin who asked');
select is((select command from cron.job where jobname = 'joker-cuts' and schedule = '* * * * *'),
  $$select private.cron_run('joker-cuts')$$, 'it runs every minute, through cron_run');
set local role authenticated;
select pg_temp.as_user(1);
select lives_ok($$insert into made select 'public', league_id
  from create_league('Publique 2378', array['stop2378-1'], true)$$,
  'a public league is created while a joker of its set is stopped');
select is((select array_agg(kind order by kind) from league_jokers
           where league_id = (select league from made where name = 'public')),
  array['cocorico', 'outsider', 'safety_net'], 'with the cards left of its set');
select throws_ok($$select create_league('Privée 2378', array['stop2378-1'], false, '{}',
  array['spy', 'safety_net', 'mirror', 'chrono', 'outsider'])$$, 'FT087', null,
  'a private league cannot take a stopped joker');

-- The Manager -------------------------------------------------------------------------------------
select is(pg_temp.cards('scout'), array[2],
  'Manager: the card of an open matchday is given back, the locked one kept');
select is(pg_temp.cards('coaching'), array[2], 'Manager: the other jokers do not move');
select is((select count(*)::int from manager_league_jokers
           where league_id = pg_temp.id('4', 1) and kind = 'scout'), 0,
  'Manager: the hand no longer has it');
select is('scout' = any ((select jokers from manager_invite_status((select invite_code
            from manager_leagues where id = pg_temp.id('4', 1))))::text[]), false,
  'Manager: nor is it shown before joining');
select is((select link from announcements where title = 'Scout retiré'), '/regles/manager',
  'Manager: the announcement leads to its rules');
reset role;
select is((select count(*)::int from manager_league_jokers
           where league_id = pg_temp.id('4', 1) and kind = 'scout'), 1,
  'Manager: the league keeps its row');
select throws_ok($$insert into manager_joker_plays (league_id, user_id, competition_id, kind)
  values (pg_temp.id('4', 1), pg_temp.id('0', 1), pg_temp.id('1', 1), 'scout')$$, 'FT045', null,
  'Manager: the database refuses the card put down again');
select is(private.active_public_manager_jokers(),
  array['home_advantage', 'personal_best', 'false_start'],
  'Manager: a public league is created with the cards left of its set');
update jokers set active = false where kind = 'express_transfer';
set local role authenticated;
select is(manager_express_transfer_state(pg_temp.id('4', 1)) -> 'in_league', 'false'::jsonb,
  'Manager: « Transfert express » leaves the team page once off');

-- Back ----------------------------------------------------------------------------------------------
select pg_temp.as_user(9);
select lives_ok($$select admin_restore_joker('predictions', 'double')$$, 'the joker is put back');
select admin_restore_joker('manager', 'scout');
select throws_ok($$select admin_restore_joker('predictions', 'double')$$, 'P0002', null,
  'it is put back once');
select is((select count(*)::int from jokers j join stamp s using (kind)
           where j.active and j.activated_at is not distinct from s.activated_at), 2,
  'back, a joker is not a new one: activated_at does not move');
select is(pg_temp.line('restore_joker'),
  jsonb_build_object('admin', pg_temp.id('0', 9), 'reason', 'bug', 'before', '{"double": false}'::jsonb,
                     'after', '{"double": true}'::jsonb, 'undo', false),
  'the history has the return, with the reason of the stop');
select is_empty($$select 1 from announcements where title in ('Double retiré', 'Scout retiré')$$,
  'the announcement goes: it is no longer true');
select pg_temp.as_user(1);
select is((select array_agg(league_id order by league_id) from league_jokers where kind = 'double'
             and league_id in (pg_temp.id('3', 1), pg_temp.id('3', 2),
                               (select league from made where name = 'public'))),
  array[pg_temp.id('3', 1)], 'the joker is back in the league that had it, and nowhere else');
select is(league_new_jokers(pg_temp.id('3', 2)), '{}'::text[], 'no creator is told of a new joker');
select is((select count(*)::int from manager_league_jokers
           where league_id = pg_temp.id('4', 1) and kind = 'scout'), 1, 'Manager: back in the hand');
reset role;
select lives_ok($$insert into league_joker_plays (league_id, user_id, event_id, kind)
  values (pg_temp.id('3', 1), pg_temp.id('0', 1), pg_temp.id('2', 1), 'double')$$,
  'the card given back can be played again');
select throws_ok($$insert into league_joker_plays (league_id, user_id, event_id, kind)
  values (pg_temp.id('3', 1), pg_temp.id('0', 2), pg_temp.id('2', 1), 'double')$$, '23505', null,
  'the one that kept its effect cannot');

select * from finish();
rollback;
