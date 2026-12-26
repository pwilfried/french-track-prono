-- pgTAP: warnings and suspensions (#2380). Players: 1 admin, 2 Sasha (sanctioned), 3 Gina, 4 Milo.
-- Sasha first does each thing a player may do (or tries it, where the game is not set up), then
-- the same calls are refused while the suspension runs, by the database, with FT014.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(100);

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('23800000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.id(p_name text) returns uuid language sql immutable as $$
  select ('23800000-0000-0000-0000-0000000000' || p_name)::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(p_n),
    'session_id', pg_temp.p(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.p(int), pg_temp.id(text), pg_temp.act_as(int)
  to authenticated, anon;

insert into auth.users (id, email)
select pg_temp.p(n), 'sanction' || n || '@example.test' from generate_series(1, 5) n;
-- A live session, asked by delete_my_account() (#2381).
insert into auth.sessions (id, user_id) values (pg_temp.p(2), pg_temp.p(2));
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), (array['Admin2380', 'Sasha2380', 'Gina2380', 'Milo2380', 'Ex2380'])[n], now(),
       n in (1, 5)
from generate_series(1, 5) n;

-- One competition of the season under way, one of the season before. Today is the Paris date, as in
-- private.is_open_to_leagues: late in the evening, the UTC date is already over there (#2689).
insert into competitions (id, slug, name, starts_on, ends_on) values
  (pg_temp.id('c1'), 'sanctions-now', 'Meeting du jour',
   (now() at time zone 'Europe/Paris')::date, (now() at time zone 'Europe/Paris')::date),
  (pg_temp.id('c2'), 'sanctions-before', 'Meeting passé', current_date - 370, current_date - 370);
-- e1 and e3 are open, e2 has started.
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.id(id), pg_temp.id('c1'), slug, '100 m', 'F', 'final', at, at
from (values ('e1', 'sanctions-open', now() + interval '2 hours'),
             ('e2', 'sanctions-started', now() - interval '1 hour'),
             ('e3', 'sanctions-open-2', now() + interval '2 hours')) v(id, slug, at);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.id('a' || n), 'sanctions-a' || n, 'Athlète Test ' || n, 'FRA', 'F'
from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select pg_temp.id(e), pg_temp.id('a' || n)
from unnest(array['e1', 'e2', 'e3']) e, generate_series(1, 3) n;

-- A league of Gina with Sasha, one she has not joined, and one she left; a public one.
insert into leagues (id, name, owner_id, invite_code, is_public) values
  (pg_temp.id('b1'), 'Ligue Une', pg_temp.p(3), 'SANCT1', false),
  (pg_temp.id('b2'), 'Ligue Deux', pg_temp.p(3), 'SANCT2', false),
  (pg_temp.id('b3'), 'Ligue Trois', pg_temp.p(3), 'SANCT3', false),
  (pg_temp.id('b4'), 'Ligue Quatre', pg_temp.p(3), 'SANCT4', true);
insert into league_competitions (league_id, competition_id)
select l.id, pg_temp.id('c1') from leagues l where l.invite_code like 'SANCT%';
insert into league_members (league_id, user_id)
select l.id, pg_temp.p(3) from leagues l where l.invite_code like 'SANCT%';
insert into league_members (league_id, user_id) values
  (pg_temp.id('b1'), pg_temp.p(2)), (pg_temp.id('b3'), pg_temp.p(2));
update league_memberships set left_at = now()
where league_id = pg_temp.id('b3') and user_id = pg_temp.p(2);
insert into league_moments (league_id, key, kind, user_id) values
  (pg_temp.id('b1'), 'new_leader:sanctions', 'new_leader', pg_temp.p(3));

-- Gina's prediction on the started final (to react to), and points of both players.
alter table predictions disable trigger trg_prediction_lock;
insert into predictions (id, user_id, event_id, competition_id, p1, p2, p3)
values (pg_temp.id('d1'), pg_temp.p(3), pg_temp.id('e2'), pg_temp.id('c1'), pg_temp.id('a1'),
        pg_temp.id('a2'), pg_temp.id('a3'));
alter table predictions enable trigger trg_prediction_lock;
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
values (pg_temp.id('e4'), pg_temp.id('c2'), 'sanctions-last-year', '100 m', 'F', 'final',
        now() - interval '370 days', now() - interval '370 days');
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select pg_temp.p(n), c, e, 'prediction', 10, 'prediction'
from generate_series(2, 3) n,
     (values (pg_temp.id('c1'), pg_temp.id('e2')), (pg_temp.id('c2'), pg_temp.id('e4'))) v(c, e);

-- Manager: a league whose mercato is open (Gina and Sasha), one that waits for players.
insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at,
                             invite_code, is_public)
values (pg_temp.id('f1'), 'Manager Un', pg_temp.p(3), '{"budget": 100}',
        array[pg_temp.id('c1')], now() - interval '1 day', 'SANCM1', false),
       (pg_temp.id('f2'), 'Manager Deux', pg_temp.p(3), '{"budget": 100}',
        array[pg_temp.id('c1')], null, 'SANCM2', true);
insert into manager_members (league_id, user_id) values
  (pg_temp.id('f1'), pg_temp.p(3)), (pg_temp.id('f1'), pg_temp.p(2)),
  (pg_temp.id('f2'), pg_temp.p(3));

-- 1. Before any sanction, Sasha plays and writes ---------------------------------------------
set local role authenticated;
select pg_temp.act_as(2);
select lives_ok($$insert into predictions (user_id, event_id, p1, p2, p3) values
  (pg_temp.p(2), pg_temp.id('e1'), pg_temp.id('a1'), pg_temp.id('a2'), pg_temp.id('a3'))$$,
  'before: a podium is saved');
select lives_ok($$select set_prediction_leagues(pg_temp.id('e1'), array[pg_temp.id('b1')])$$,
  'before: it counts in a league');
select lives_ok($$select play_league_joker(pg_temp.id('b1'), pg_temp.id('e1'),
  (select kind from league_jokers where league_id = pg_temp.id('b1')
     and kind not in ('sabotage', 'mirror', 'chrono', 'cocorico', 'spy') order by kind limit 1))$$,
  'before: a joker is played');
select lives_ok($$select add_moment_reaction(pg_temp.id('b1'), 'new_leader:sanctions', 'clap')$$,
  'before: a reaction to a moment');
select is((select count(*)::int from my_sanctions()), 0, 'before: no sanction to read');

-- 2. Rights ------------------------------------------------------------------------------------
select throws_ok($$select admin_suspend_player(pg_temp.p(3), '7_days', 'Motif')$$, '42501', null,
  'a player suspends nobody');
select throws_ok($$select admin_warn_player(pg_temp.p(3), 'Motif')$$, '42501', null,
  'a player warns nobody');
select throws_ok($$select admin_lift_suspension(pg_temp.p(2))$$, '42501', null,
  'a player lifts no suspension');
select throws_ok($$insert into player_sanctions (user_id, kind, reason)
  values (pg_temp.p(3), 'warning', 'Motif')$$, '42501', null, 'a player writes no sanction');
select throws_ok($$select private.is_suspended(pg_temp.p(3))$$, '42501', null,
  'a player cannot ask who is suspended');
select throws_ok($$select private.running_suspension(pg_temp.p(3))$$, '42501', null,
  'nor read a running suspension');
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok($$select * from player_sanctions$$, '42501', null,
  'a visitor reads no sanction');
select throws_ok($$select * from my_sanctions()$$, '42501', null, 'nor calls my_sanctions');
select throws_ok($$select mark_my_sanction_read(pg_temp.p(2))$$, '42501', null,
  'nor mark_my_sanction_read');
select throws_ok($$select admin_suspend_player(pg_temp.p(3), '7_days', 'Motif')$$, '42501', null,
  'nor admin_suspend_player');
select throws_ok($$select admin_warn_player(pg_temp.p(3), 'Motif')$$, '42501', null,
  'nor admin_warn_player');
select throws_ok($$select admin_lift_suspension(pg_temp.p(3))$$, '42501', null,
  'nor admin_lift_suspension');
select throws_ok($$select private.is_suspended(pg_temp.p(3))$$, '42501', null,
  'nor asks who is suspended');

-- 3. What the admin may enter --------------------------------------------------------------------
reset role;
set local role authenticated;
select pg_temp.act_as(1);
select throws_ok($$select admin_suspend_player(pg_temp.p(2), '7_days', '   ')$$, '22023', null,
  'an empty reason is refused');
select throws_ok($$select admin_suspend_player(pg_temp.p(2), '7_days', repeat('a', 201))$$,
  '22023', null, 'a reason over 200 characters is refused');
select throws_ok($$select admin_suspend_player(pg_temp.p(2), '1_day', 'Motif')$$, '22023', null,
  'another length is refused');
select throws_ok($$select admin_suspend_player(pg_temp.p(2), null, 'Motif')$$, '22023', null,
  'a missing length is refused, never for good');
select throws_ok($$select admin_warn_player(pg_temp.p(2), null)$$, '22023', null,
  'a warning needs a reason');
select throws_ok($$select admin_suspend_player(pg_temp.p(5), 'for_good', 'Motif')$$, 'P0002', null,
  'an admin is never suspended');
select throws_ok($$select admin_warn_player(pg_temp.p(5), 'Motif')$$, 'P0002', null,
  'nor warned');
select throws_ok($$select admin_lift_suspension(pg_temp.p(2))$$, 'FT131', null,
  'nothing to lift for a player who is not suspended');

-- 4. Suspended for 7 days ------------------------------------------------------------------------
create temp table line (name text primary key, id uuid);
select lives_ok($$insert into line values ('suspend', admin_suspend_player(pg_temp.p(2), '7_days',
  '  Propos insultants  '))$$, 'the admin suspends for 7 days');
select results_eq(
  $$select kind, reason, ends_at - starts_at, lifted_at from player_sanctions
    where user_id = pg_temp.p(2)$$,
  $$values ('suspension', 'Propos insultants', interval '7 days', null::timestamptz)$$,
  'with a start, an end and the reason');
select throws_ok($$select admin_suspend_player(pg_temp.p(2), '7_days', 'Motif')$$, 'FT130', null,
  'a double tap does not suspend twice');

select pg_temp.act_as(2);
select results_eq(
  $$select kind, reason, ends_at = starts_at + interval '7 days', running, read from my_sanctions()$$,
  $$values ('suspension', 'Propos insultants', true, true, false)$$,
  'the player reads why, until when, and that it is not read yet');

-- 5. What the database refuses, one test per action ----------------------------------------------
create function pg_temp.refused(p_sql text, p_what text) returns text language sql as $$
  select throws_ok(p_sql, 'FT014', null, 'suspended: ' || p_what)
$$;
select pg_temp.refused($$insert into predictions (user_id, event_id, p1, p2, p3) values
  (pg_temp.p(2), pg_temp.id('e3'), pg_temp.id('a1'), pg_temp.id('a2'), pg_temp.id('a3'))$$,
  'no new podium');
select pg_temp.refused($$update predictions set p1 = pg_temp.id('a2'), p2 = pg_temp.id('a1')
  where user_id = pg_temp.p(2) and event_id = pg_temp.id('e1')$$, 'no podium changed');
select pg_temp.refused($$delete from predictions where user_id = pg_temp.p(2)$$,
  'no podium taken back');
select pg_temp.refused($$select set_prediction_leagues(pg_temp.id('e1'), '{}')$$,
  'no podium taken out of a league');
select pg_temp.refused($$select play_league_joker(pg_temp.id('b1'), pg_temp.id('e1'),
  (select kind from league_jokers where league_id = pg_temp.id('b1')
     and kind not in ('sabotage', 'mirror', 'chrono', 'cocorico', 'spy')
   order by kind desc limit 1))$$, 'no joker played');
select pg_temp.refused($$select remove_league_joker(pg_temp.id('b1'), pg_temp.id('e1'))$$,
  'no joker taken back');
select pg_temp.refused($$select create_league('Ma ligue', array['sanctions-now'])$$,
  'no league created');
select pg_temp.refused($$select join_league('SANCT2')$$, 'no league joined by its code');
select pg_temp.refused($$select join_public_league(pg_temp.id('b4'))$$, 'no public league joined');
select pg_temp.refused($$select rejoin_league(pg_temp.id('b3'))$$, 'no league joined again');
select pg_temp.refused($$select join_manager_league('SANCM2')$$, 'no Manager league joined');
select pg_temp.refused($$select join_public_manager_league(pg_temp.id('f2'))$$,
  'no public Manager league joined');
select pg_temp.refused($$insert into reactions (prediction_id, user_id, emoji)
  values (pg_temp.id('d1'), pg_temp.p(2), 'clap')$$, 'no reaction to a prediction');
select pg_temp.refused(
  $$select add_moment_reaction(pg_temp.id('b1'), 'new_leader:sanctions', 'record')$$,
  'no reaction to a moment');
select pg_temp.refused($$select send_moment_message(pg_temp.id('b1'), 'new_leader:sanctions',
  'anything')$$, 'no message on a moment');
select pg_temp.refused($$select send_suggestion('idea', 'Une idée de dix lettres', null)$$,
  'no idea sent');
select pg_temp.refused($$select report_league(pg_temp.id('b4'))$$, 'no league reported');
select pg_temp.refused($$select invite_manager_replacement(pg_temp.id('f1'), pg_temp.p(2),
  'Milo2380')$$, 'no Manager invitation sent');

-- The Manager calls check the state of the league first; whatever they write is refused. Written
-- here straight in their tables, with the player's session, past those first checks.
reset role;
select pg_temp.refused($$insert into manager_leagues (name, owner_id, competition_ids, rules)
  values ('Ma ligue', pg_temp.p(2), '{}', '{}');
  insert into manager_members (league_id, user_id) select id, owner_id from manager_leagues
  where owner_id = pg_temp.p(2)$$, 'no Manager league created');
select pg_temp.refused($$insert into manager_bids (league_id, user_id, athlete_id, amount)
  values (pg_temp.id('f1'), pg_temp.p(2), pg_temp.id('a1'), 5)$$, 'no bid');
select pg_temp.refused($$insert into manager_drafts (league_id, user_id, athlete_id, amount)
  values (pg_temp.id('f1'), pg_temp.p(2), pg_temp.id('a1'), 5)$$, 'no bid prepared');
select pg_temp.refused($$insert into manager_round_done (league_id, round, user_id)
  values (pg_temp.id('f1'), 1, pg_temp.p(2))$$, 'no mercato round finished');
select pg_temp.refused($$update manager_members set mercato_done_at = now()
  where user_id = pg_temp.p(2)$$, 'no mercato closed');
select pg_temp.refused($$insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
  values (pg_temp.id('f1'), pg_temp.id('c1'), pg_temp.p(2), '{}')$$, 'no lineup');
select pg_temp.refused($$insert into manager_joker_plays (league_id, user_id, competition_id, kind)
  values (pg_temp.id('f1'), pg_temp.p(2), pg_temp.id('c1'), 'captain')$$, 'no Manager joker');
select pg_temp.refused($$insert into manager_express_transfers (league_id, user_id, out_id, in_id,
  out_amount, in_amount) values (pg_temp.id('f1'), pg_temp.p(2), pg_temp.id('a1'),
  pg_temp.id('a2'), 1, 1)$$, 'no express transfer');
select pg_temp.refused($$update manager_members set user_id = pg_temp.p(2)
  where league_id = pg_temp.id('f2') and user_id = pg_temp.p(3)$$, 'no team taken over');
select pg_temp.refused($$insert into moment_reaction_reports (reaction_id, user_id)
  select id, pg_temp.p(2) from moment_reactions limit 1$$, 'no reaction reported');
select pg_temp.refused($$select save_express_team(gen_random_uuid(), '[]')$$,
  'no Manager express team');
select pg_temp.refused($$select answer_pentathlon(gen_random_uuid(), '1')$$,
  'no pentathlon answer');
select pg_temp.refused($$select set_national_team_pick('sanctions-now', pg_temp.id('a1'), true)$$,
  'no national team pick');

-- 6. What stays ------------------------------------------------------------------------------------
set local role authenticated;
select is((select count(*)::int from predictions where user_id = pg_temp.p(2)), 1,
  'the podium saved before stays');
select is((select count(*)::int from league_members where league_id = pg_temp.id('b1')), 2,
  'the player still reads their league');
select lives_ok($$select remove_moment_reaction(pg_temp.id('b1'), 'new_leader:sanctions', 'clap')$$,
  'a reaction can be taken back');
select lives_ok($$update profiles set pseudo = 'Sasha2380b' where id = pg_temp.p(2)$$,
  'the pseudo can be changed');
select mark_my_sanction_read((select id from my_sanctions()));
select is((select read from my_sanctions()), false,
  'a suspension that runs is not closed: its end is still to be told');

-- The others see no difference: points, place, league; and read nothing of the sanction.
select pg_temp.act_as(3);
select is((select count(*)::int from player_sanctions), 0, 'another player reads no sanction');
select is((select count(*)::int from my_sanctions()), 0, 'nor through my_sanctions');
select mark_my_sanction_read((select id from line limit 0));
select is((select blocked_at from read_profile(pg_temp.p(2))), null, 'nor through the profile');
select is((select array_agg(pseudo order by pseudo) from ranking_page(array['sanctions-now'])),
  array['Gina2380', 'Sasha2380b'], '7 days: the player keeps their place in the ranking');
select is((select count(*)::int from league_members where league_id = pg_temp.id('b1')), 2,
  '7 days: and in the league');
select lives_ok($$insert into predictions (user_id, event_id, p1, p2, p3) values
  (pg_temp.p(3), pg_temp.id('e1'), pg_temp.id('a1'), pg_temp.id('a2'), pg_temp.id('a3'))$$,
  'the others play on');

-- The points of a podium saved before are written while the suspension runs, by the admin.
select pg_temp.act_as(1);
select lives_ok($$insert into score_events (user_id, competition_id, event_id, source, points, reason)
  values (pg_temp.p(2), pg_temp.id('c1'), pg_temp.id('e1'), 'prediction', 5, 'prediction')$$,
  'a podium saved before the suspension still scores');

-- 7. The end comes by itself -------------------------------------------------------------------------
reset role;
update player_sanctions set starts_at = now() - interval '7 days', ends_at = now()
where user_id = pg_temp.p(2);
set local role authenticated;
select pg_temp.act_as(2);
select lives_ok($$insert into predictions (user_id, event_id, p1, p2, p3) values
  (pg_temp.p(2), pg_temp.id('e3'), pg_temp.id('a1'), pg_temp.id('a2'), pg_temp.id('a3'))$$,
  'once the end has passed, the player plays again, without any task');
select results_eq($$select running, read from my_sanctions()$$, $$values (false, false)$$,
  'the end is still to be told');
select mark_my_sanction_read((select id from my_sanctions()));
select is((select read from my_sanctions()), true, 'closed once');

-- 8. For good, then lifted, with the Historique -----------------------------------------------------
select pg_temp.act_as(1);
insert into line values ('ban', admin_suspend_player(pg_temp.p(2), 'for_good', 'Triche'));
select results_eq(
  $$select action, payload ->> 'action', before, after, reversible, reason from admin_actions
    where id = (select id from line where name = 'ban')$$,
  $$values ('moderate_player', 'suspend', '{"suspension": null}'::jsonb,
            '{"suspension": "for_good"}'::jsonb, true, 'Triche')$$,
  'the Historique tells what, why, and can undo it');
select pg_temp.act_as(3);
select is((select array_agg(pseudo) from ranking_page(array['sanctions-now'])), array['Gina2380'],
  'for good: out of the ranking under way');
select is((select array_agg(pseudo order by pseudo) from ranking_page(array['sanctions-before'])),
  array['Gina2380', 'Sasha2380b'], 'but still in the ranking of a finished season');
select is((select array_agg(distinct competition_id) from score_events
           where user_id = pg_temp.p(2)), array[pg_temp.id('c2')],
  'the score lines follow the same rule');
select pg_temp.act_as(2);
select results_eq($$select running, ends_at from my_sanctions() limit 1$$,
  $$values (true, null::timestamptz)$$, 'the player reads it has no end');
select pg_temp.refused($$delete from predictions where user_id = pg_temp.p(2)$$,
  'for good: nothing is played');

select pg_temp.act_as(1);
select lives_ok($$insert into line values ('lift', admin_lift_suspension(pg_temp.p(2)))$$,
  'the admin lifts it');
select is((select blocked_at from read_profile(pg_temp.p(2))), null,
  'lifted: the player is back in the rankings');
select throws_ok(format('select admin_undo_action(%L)', (select id from line where name = 'ban')),
  'FT070', null, 'a suspension lifted since is not undone: undo the lifting first');
select lives_ok(format('select admin_undo_action(%L)', (select id from line where name = 'lift')),
  'the lifting is undone');
select throws_ok(format('select admin_undo_action(%L)', (select id from line where name = 'lift')),
  'FT069', null, 'once');
select is((select blocked_at is not null from read_profile(pg_temp.p(2))), true,
  'the suspension for good runs again');
select lives_ok(format('select admin_undo_action(%L)', (select id from line where name = 'ban')),
  'the suspension is undone');
select is((select blocked_at from read_profile(pg_temp.p(2))), null, 'undone: back in the rankings');
select is((select count(*)::int from player_sanctions where user_id = pg_temp.p(2)
           and reason = 'Triche'), 0, 'undone: the player reads nothing of it');
select is((select count(*)::int from admin_actions
           where undoes in (select id from line)), 2, 'both undoings are lines of the Historique');

-- 9. A warning -----------------------------------------------------------------------------------------
insert into line values ('warn', admin_warn_player(pg_temp.p(2), 'Pseudo inapproprié'));
select pg_temp.act_as(2);
select results_eq($$select kind, reason, running, read from my_sanctions() limit 1$$,
  $$values ('warning', 'Pseudo inapproprié', false, false)$$, 'the player reads the warning');
select lives_ok($$update predictions set p1 = pg_temp.id('a2'), p2 = pg_temp.id('a1')
  where user_id = pg_temp.p(2) and event_id = pg_temp.id('e1')$$, 'a warned player plays on');
select mark_my_sanction_read((select id from my_sanctions() where kind = 'warning'));
select is((select read from my_sanctions() where kind = 'warning'), true, 'and closes the message');
select pg_temp.act_as(1);
select lives_ok(format('select admin_undo_action(%L)', (select id from line where name = 'warn')),
  'a warning is undone too');
select is((select count(*)::int from player_sanctions where kind = 'warning'), 0, 'and gone');

-- 10. A suspended player deletes their account, sanctions included ------------------------------------
select admin_suspend_player(pg_temp.p(2), '30_days', 'Spam');
select is((select ends_at - starts_at from player_sanctions
           where user_id = pg_temp.p(2) and reason = 'Spam'), interval '30 days',
  'a suspension of 30 days');
select pg_temp.act_as(2);
select lives_ok($$select delete_my_account()$$, 'a suspended player deletes their account');
reset role;
select is((select count(*)::int from player_sanctions where user_id = pg_temp.p(2)), 0,
  'their sanctions go with it');

select * from finish();
rollback;
