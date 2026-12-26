-- pgTAP: the attacks of the v0.71 break check (#1500) the database pushes back: suspensions (#2380),
-- search by e-mail (#1323), reports (#2388, #1925), league admin (#1326), official league (#1327)
-- and counted openings (#2106). What the tests of these issues already replay is not here; the
-- same taps sent at once by several connections were replayed by hand.
-- Rolled back at the end.
begin;
select plan(46);

-- 1 is the admin, 2 the suspended player, 3 and 4 are others, 5 has not come for 90 days.
create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('c1500000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
-- Signed in with a live session; p_extra: what a forged token would add.
create function pg_temp.act_as(p_n int, p_aal text default 'aal2', p_extra jsonb default '{}')
returns void language sql as $$
  select set_config('request.jwt.claims', (jsonb_build_object('sub', pg_temp.p(p_n),
    'session_id', pg_temp.p(p_n), 'role', 'authenticated', 'aal', p_aal) || p_extra)::text, true)
$$;
-- Runs a request as the caller; its error code, « ok » without one.
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int, text, jsonb), pg_temp.attempt(text)
  to authenticated, anon;

insert into auth.users (id, email, last_sign_in_at)
select pg_temp.p(n), 'casse71-' || n || '@example.test',
       now() - case when n = 5 then interval '90 days' else interval '0' end
from generate_series(1, 5) n;
insert into auth.sessions (id, user_id) select pg_temp.p(n), pg_temp.p(n) from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin, created_at)
select pg_temp.p(n), 'Casse71 ' || n, now(), n = 1, now() - interval '100 days'
from generate_series(1, 5) n;
insert into competitions (id, slug, name, starts_on, ends_on)
values (pg_temp.p(1), 'casse71', 'Meeting Casse71', current_date + 30, current_date + 30);
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
values (pg_temp.p(1), pg_temp.p(1), 'casse71-100m', '100 m', 'F', 'final',
        now() + interval '30 days', now() + interval '30 days');
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.p(n), 'casse71-' || n, 'Athlète Casse71 ' || n, 'FRA', 'F' from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select pg_temp.p(1), pg_temp.p(n) from generate_series(1, 3) n;
-- League 3 belongs to player 3, league 5 to the inactive player 5.
insert into leagues (id, name, owner_id, is_public) values
  (pg_temp.p(3), 'Ligue Casse71', pg_temp.p(3), true),
  (pg_temp.p(5), 'Ligue Endormie71', pg_temp.p(5), true);
insert into league_competitions (league_id, competition_id) values (pg_temp.p(3), pg_temp.p(1));
insert into league_members (league_id, user_id, role) values
  (pg_temp.p(3), pg_temp.p(3), 'owner'), (pg_temp.p(3), pg_temp.p(2), 'member'),
  (pg_temp.p(5), pg_temp.p(5), 'owner'), (pg_temp.p(5), pg_temp.p(3), 'member'),
  (pg_temp.p(5), pg_temp.p(4), 'member');
insert into league_moments (league_id, key, kind, user_id)
values (pg_temp.p(3), 'new_leader:casse71', 'new_leader', pg_temp.p(3));
insert into manager_leagues (id, name, owner_id, rules, competition_ids)
values (pg_temp.p(3), 'Manager Casse71', pg_temp.p(3), '{"budget": 100}', array[pg_temp.p(1)]);
insert into manager_members (league_id, user_id)
values (pg_temp.p(3), pg_temp.p(3)), (pg_temp.p(3), pg_temp.p(2));
insert into manager_drafts (league_id, user_id, athlete_id, amount)
values (pg_temp.p(3), pg_temp.p(2), pg_temp.p(1), 5);
insert into manager_joker_plays (league_id, user_id, competition_id, kind)
values (pg_temp.p(3), pg_temp.p(2), pg_temp.p(1), 'captain');

-- 1. The back-office functions ----------------------------------------------------------------------
create temp table admin_calls (call text);
insert into admin_calls values
  ('admin_find_player_by_email(''casse71-2@example.test'')'),
  ('admin_list_players()'), ('admin_player_counts()'), ('admin_player_file(pg_temp.p(2))'),
  ('admin_warn_player(pg_temp.p(2), ''Motif'')'),
  ('admin_suspend_player(pg_temp.p(2), ''for_good'', ''Motif'')'),
  ('admin_lift_suspension(pg_temp.p(2))'), ('admin_delete_player(pg_temp.p(2), ''Motif'')'),
  ('admin_sign_out_player(pg_temp.p(2))'), ('admin_replace_pseudo(pg_temp.p(2), ''Motif'')'),
  ('admin_next_report()'), ('admin_decide_report(''pseudo'', pg_temp.p(2), ''dismiss'')'),
  ('admin_list_leagues()'), ('admin_league_file(pg_temp.p(5))'),
  ('admin_set_league_admin(pg_temp.p(5), pg_temp.p(3))'),
  ('admin_set_official_league(pg_temp.p(3), true)'),
  ('admin_undo_action(pg_temp.p(1))'), ('admin_pushes_history()');
grant select on admin_calls to authenticated, anon;

set local role anon;
select is_empty($$select call from admin_calls where pg_temp.attempt('select ' || call) <> '42501'$$,
  'a visitor calls none of the functions of the back-office');
reset role;
set local role authenticated;
select pg_temp.act_as(3);
select is_empty($$select call from admin_calls where pg_temp.attempt('select ' || call) <> '42501'$$,
  'nor does a player');
select pg_temp.act_as(3, 'aal2', '{"is_admin": true, "user_metadata": {"is_admin": true},
                                   "app_metadata": {"is_admin": true}}');
select is_empty($$select call from admin_calls where pg_temp.attempt('select ' || call) <> '42501'$$,
  'nor a player whose token says they are an admin');
select pg_temp.act_as(1, 'aal1');
select is_empty($$select call from admin_calls where pg_temp.attempt('select ' || call) <> '42501'$$,
  'nor an admin without the second factor');

-- 2. The search by e-mail ---------------------------------------------------------------------------
select pg_temp.act_as(1);
select is_empty($$
  select v from unnest(array['casse71-2', '@example.test', 'casse71-2@', '%', 'casse71-_@example.test',
                             '', 'casse71-2@example.test'' or ''1''=''1']) v
  where admin_find_player_by_email(v) is not null$$,
  'a part of an address, a joker sign, nothing or some SQL finds nobody');
select is(admin_find_player_by_email('  CASSE71-2@Example.TEST '), pg_temp.p(2),
  'the whole address does');
select is_empty($$select v from unnest(array['casse71-2@example.test', '@example.test', 'example.test']) v
                  where exists (select 1 from admin_list_players(v))$$,
  'the untraced search by pseudo never searches the addresses');
reset role;
select is((select count(*)::int from admin_actions
           where action = 'search_email' and admin_id = pg_temp.p(1)), 8,
  'each search left its line, those that found nobody included');
select is_empty($$select id from admin_actions
                  where action = 'search_email' and admin_id = pg_temp.p(1)
                    and payload::text ~* '@|example'$$,
  'and no line keeps the address typed');
set local role authenticated;
select pg_temp.act_as(1);
select is(pg_temp.attempt($$select admin_log_security_event('search_email', '{}')$$), '22023',
  'a line of search is not written by hand');
select is(pg_temp.attempt('delete from admin_actions'), '42501', 'nor erased');

-- 3. Playing while suspended ------------------------------------------------------------------------
select isnt(admin_suspend_player(pg_temp.p(2), '7_days', 'Motif secret'), null, 'player 2 is suspended');
select pg_temp.act_as(2);
select is(pg_temp.attempt($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (pg_temp.p(2), pg_temp.p(1), pg_temp.p(1), pg_temp.p(2), pg_temp.p(3))
  on conflict (user_id, event_id) do update set p1 = excluded.p1$$), 'FT014',
  'no podium by an insert that turns into a change');
select is(pg_temp.attempt($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (pg_temp.p(3), pg_temp.p(1), pg_temp.p(1), pg_temp.p(2), pg_temp.p(3))$$), '42501',
  'nor in the name of another player');
select is(pg_temp.attempt($$select withdraw_manager_draft(pg_temp.p(3), pg_temp.p(1))$$), 'FT014',
  'no prepared bid taken back');
select is(pg_temp.attempt($$update player_sanctions set ends_at = now(), lifted_at = now()$$), '42501',
  'the player does not shorten their suspension');
select is(pg_temp.attempt('delete from player_sanctions'), '42501', 'nor erases it');
select is(pg_temp.attempt($$select mark_my_sanction_read((select id from my_sanctions()))$$), 'ok',
  'closing the message early raises nothing');
select is((select running from my_sanctions()), true, 'and lifts nothing');
delete from profiles where id = pg_temp.p(2);
select is((select count(*)::int from profiles where id = pg_temp.p(2)), 1,
  'the profile is not deleted to make a new one under the same account');
select is(pg_temp.attempt($$select private.follow_suspension(pg_temp.p(2))$$), '42501',
  'the functions behind are closed');
reset role;
-- Whatever the function, the row is refused with the player's session.
select is(pg_temp.attempt($$update manager_joker_plays set coached_at = now()
  where user_id = pg_temp.p(2)$$), 'FT014', 'no Manager joker used during a matchday');
select is(pg_temp.attempt($$delete from manager_joker_plays where user_id = pg_temp.p(2)$$), 'FT014',
  'nor taken back');
select is(pg_temp.attempt($$insert into pseudo_reports (player_id, pseudo, user_id, reason)
  values (pg_temp.p(3), 'Casse71 3', pg_temp.p(2), 'offensive')$$), 'FT014', 'no pseudo reported');

-- What the others may learn of it.
set local role authenticated;
select pg_temp.act_as(3);
select is((select count(*)::int from player_sanctions), 0,
  'the admin of their league reads no sanction');
select is(pg_temp.attempt('select blocked_at from profiles'), '42501', 'nor who is blocked');
select is((select count(*)::int from my_sanctions()), 0, 'my_sanctions gives nothing of another');
select is_empty($$select id from admin_actions$$, 'nor does the Historique');
select mark_my_sanction_read(s.id) from player_sanctions s;
reset role;
select is((select read_at from player_sanctions where user_id = pg_temp.p(2)), null,
  'nobody closes the message of another');

-- 4. Leaving stays open, with a prepared bid and a joker played -------------------------------------
set local role authenticated;
select pg_temp.act_as(2);
select is(pg_temp.attempt('select leave_manager_league(pg_temp.p(3))'), 'ok',
  'a suspended player leaves a Manager league that waits');
select is(pg_temp.attempt('select leave_league(pg_temp.p(3))'), 'ok', 'and a league');
select is(pg_temp.attempt('select join_public_league(pg_temp.p(3))'), 'FT014',
  'but does not come back');

-- 5. Undoing out of order ---------------------------------------------------------------------------
select pg_temp.act_as(1);
create temp table lines (step text, id uuid);
insert into lines values ('lift', admin_lift_suspension(pg_temp.p(2)));
insert into lines values ('again', admin_suspend_player(pg_temp.p(2), 'for_good', 'Motif'));
select is(pg_temp.attempt($$select admin_undo_action((select id from lines where step = 'lift'))$$),
  'FT070', 'a lifting is not undone over a newer suspension: never two at once');
select is(pg_temp.attempt($$select admin_undo_action((select id from lines where step = 'again'))$$),
  'ok', 'the newer one is undone first');
select is(pg_temp.attempt($$select admin_undo_action((select id from lines where step = 'lift'))$$),
  'ok', 'then the lifting');
reset role;
select is((select count(*)::int from player_sanctions
           where user_id = pg_temp.p(2) and lifted_at is null), 1, 'one suspension is back, no more');
select is((select blocked_at from profiles where id = pg_temp.p(2)), null,
  'for 7 days, so the player stays in the rankings');

-- 6. Reports ----------------------------------------------------------------------------------------
insert into moment_reactions (id, league_id, moment_key, user_id, kind, code)
values (pg_temp.p(6), pg_temp.p(3), 'new_leader:casse71', pg_temp.p(3), 'emoji', 'record');
insert into moment_reaction_reports (reaction_id, user_id) values (pg_temp.p(6), pg_temp.p(4));
set local role authenticated;
select pg_temp.act_as(1);
select is_empty($$
  select k, d, r, t from (values
    ('message', 'warn', 'Motif', 'FT134'), ('league', 'warn', 'Motif', 'FT134'),
    ('pseudo', 'warn', 'Motif', 'FT134'), ('emoji', 'for_good', 'Motif', '22023'),
    ('emoji', null, 'Motif', '22023'), (null, 'warn', 'Motif', '22023'),
    ('emoji', 'warn', null, '22023'), ('emoji', 'suspend', '   ', '22023'),
    ('emoji', 'warn', repeat('x', 201), '22023')) v(k, d, r, t)
  where pg_temp.attempt(format('select admin_decide_report(%L, pg_temp.p(6), %L, %L)', k, d, r))
        <> t$$,
  'a reaction is not handled as another kind, nor with an unknown decision or without a true reason');
reset role;
select is((select hidden_at from moment_reactions where id = pg_temp.p(6)), null,
  'and it is still shown');
select is((select count(*)::int from player_sanctions where user_id = pg_temp.p(3)), 0,
  'its author without any sanction');

-- 7. The admin of a league --------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act_as(4);
select is(pg_temp.attempt($$select transfer_league(pg_temp.p(5), pg_temp.p(4))$$), '42501',
  'a member does not take the league of an inactive admin');
update leagues set owner_id = pg_temp.p(4) where id = pg_temp.p(5);
select pg_temp.act_as(1);
insert into lines values ('named', admin_set_league_admin(pg_temp.p(5), pg_temp.p(3)));
select is((select before ->> 'league_admin' from admin_actions
           where id = (select id from lines where step = 'named')), 'Casse71 5',
  'nor by writing in the table: the inactive one still had it');
select pg_temp.act_as(3);
select transfer_league(pg_temp.p(5), pg_temp.p(4));
select pg_temp.act_as(1);
select is(pg_temp.attempt($$select admin_undo_action((select id from lines where step = 'named'))$$),
  'FT070', 'a naming is not undone once the league was handed to somebody else');

-- 8. The counted openings ---------------------------------------------------------------------------
reset role;
set local role anon;
select is(pg_temp.attempt('select opened from admin_pushes'), '42501',
  'a visitor does not read the counter');
select is(pg_temp.attempt('update admin_pushes set opened = 1000'), '42501', 'nor writes it');

-- 9. Deleting the account ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select pg_temp.act_as(2);
select is(pg_temp.attempt('select delete_my_account()'), 'ok',
  'a suspended player deletes their account, whatever they left');

select * from finish();
rollback;
