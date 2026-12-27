-- pgTAP: the back-office list of players read in the database, and the search by exact e-mail (#1323).
begin;
select plan(36);

insert into auth.users (id, email, last_sign_in_at) values
  ('ababab13-0000-0000-0000-000000000001', 'admin-search@example.test', now()),
  ('ababab13-0000-0000-0000-000000000002', 'lola.zfind@example.test', now()),
  ('ababab13-0000-0000-0000-000000000003', 'idle.zfind@example.test', now() - interval '40 days'),
  ('ababab13-0000-0000-0000-000000000004', 'reported.zfind@example.test', now()),
  ('ababab13-0000-0000-0000-000000000005', 'no-profile.zfind@example.test', now()),
  ('ababab13-0000-0000-0000-000000000006', 'admin-other@example.test', now());
insert into profiles (id, pseudo, age_confirmed_at, is_admin, created_at) values
  ('ababab13-0000-0000-0000-000000000001', 'Admin Search', now(), true, now() - interval '50 days'),
  ('ababab13-0000-0000-0000-000000000002', 'Lola Zfind', now(), false, now()),
  ('ababab13-0000-0000-0000-000000000003', 'Éloïse Zfind', now(), false, now() - interval '60 days'),
  ('ababab13-0000-0000-0000-000000000004', 'Rémi Zfind', now(), false, now() - interval '20 days'),
  ('ababab13-0000-0000-0000-000000000006', 'Admin Other', now(), true, now() - interval '50 days');

-- The counters before the figures below: compared, never exact (other rows may be there).
create temp table before_counts as select null::bigint as reported, null::bigint as blocked,
  null::bigint as to_handle where false;
grant all on before_counts to authenticated;

-- A direct call by a visitor, then by a signed-in player, then by an admin without the second factor.
set local role anon;
select throws_ok($$select admin_find_player_by_email('lola.zfind@example.test')$$, '42501', null,
  'a visitor cannot search by e-mail');
select throws_ok($$select * from admin_list_players('zfind')$$, '42501', null,
  'a visitor cannot list players');
select throws_ok($$select * from admin_player_counts()$$, '42501', null,
  'a visitor cannot count players');
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ababab13-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_find_player_by_email('lola.zfind@example.test')$$, '42501', null,
  'a player cannot search by e-mail');
select throws_ok($$select * from admin_list_players('zfind')$$, '42501', null,
  'a player cannot search the list');
select throws_ok($$select * from admin_player_counts()$$, '42501', null,
  'a player cannot count players');
select throws_ok($$select * from private.player_filters$$, '42501', null,
  'a player cannot read the filters of the players');
select set_config('request.jwt.claims',
  '{"sub":"ababab13-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select admin_find_player_by_email('lola.zfind@example.test')$$, '42501', null,
  'an admin without the second factor cannot search by e-mail');

select set_config('request.jwt.claims',
  '{"sub":"ababab13-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
insert into before_counts select reported, blocked, to_handle from admin_player_counts();

-- One league of Rémi reported; one of his reactions too, then dismissed.
reset role;
insert into leagues (id, name, owner_id) values
  ('ababab13-1111-0000-0000-000000000001', 'Ligue Zfind', 'ababab13-0000-0000-0000-000000000004');
insert into league_reports (league_id, user_id) values
  ('ababab13-1111-0000-0000-000000000001', 'ababab13-0000-0000-0000-000000000002');
insert into league_moments (league_id, key, kind, user_id) values
  ('ababab13-1111-0000-0000-000000000001', 'zfind', 'badge', 'ababab13-0000-0000-0000-000000000002');
insert into moment_reactions (id, league_id, moment_key, user_id, kind, code) values
  ('ababab13-2222-0000-0000-000000000001', 'ababab13-1111-0000-0000-000000000001', 'zfind',
   'ababab13-0000-0000-0000-000000000004', 'message', 'rematch'),
  ('ababab13-2222-0000-0000-000000000002', 'ababab13-1111-0000-0000-000000000001', 'zfind',
   'ababab13-0000-0000-0000-000000000002', 'message', 'rematch');
insert into moment_reaction_reports (reaction_id, user_id, dismissed_at) values
  ('ababab13-2222-0000-0000-000000000001', 'ababab13-0000-0000-0000-000000000002', null),
  ('ababab13-2222-0000-0000-000000000002', 'ababab13-0000-0000-0000-000000000004', now());
update profiles set blocked_at = now() where id = 'ababab13-0000-0000-0000-000000000003';
-- The events may be locked by now: written without the triggers.
set local session_replication_role = replica;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select 'ababab13-0000-0000-0000-000000000004', e.event_id, v.competition_id, e.ids[1], e.ids[2], e.ids[3]
from (select event_id, array_agg(athlete_id order by athlete_id) as ids from entries
      group by event_id having count(*) >= 3 order by event_id limit 1) e
join events v on v.id = e.event_id;
set local session_replication_role = origin;
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select v.u, e.competition_id, e.id, 'prediction', v.p, 'prediction'
from (values ('ababab13-0000-0000-0000-000000000002'::uuid, 1000005),
             ('ababab13-0000-0000-0000-000000000004'::uuid, 1000012)) v(u, p),
     (select id, competition_id from events order by id limit 1) e;
set local role authenticated;

-- The list.
select results_eq($$select pseudo from admin_list_players('zfind')$$,
  $$values ('Lola Zfind'), ('Rémi Zfind'), ('Éloïse Zfind')$$, 'the newest player comes first');
select results_eq($$select pseudo, total::int from admin_list_players('zfind', p_limit => 1, p_offset => 1)$$,
  $$values ('Rémi Zfind', 3)$$, 'one page of the list says how many players there are in all');
select results_eq($$select pseudo from admin_list_players('  ZFIND eloise ')$$,
  $$values ('Éloïse Zfind')$$, 'a pseudo is found whatever the case, the accents and the order');
select is((select count(*)::int from admin_list_players('zfind@example')), 0,
  'the search of the list never reads the addresses');
select results_eq($$select pseudo from admin_list_players('zfind', 'reported')$$,
  $$values ('Rémi Zfind')$$, 'reported: a dismissed report does not count');
select is((select reports::int from admin_list_players('remi zfind')), 2,
  'the reports of a league and of a reaction add up');
select results_eq($$select pseudo from admin_list_players('zfind', 'blocked')$$,
  $$values ('Éloïse Zfind')$$, 'suspended players');
select results_eq($$select pseudo from admin_list_players('zfind', 'fresh')$$,
  $$values ('Lola Zfind')$$, 'players signed up in the last 7 days');
select results_eq($$select pseudo from admin_list_players('zfind', 'idle')$$,
  $$values ('Éloïse Zfind')$$, 'players without any activity for 30 days');
select results_eq($$select pseudo from admin_list_players('zfind', 'no_prediction')$$,
  $$values ('Lola Zfind'), ('Éloïse Zfind')$$, 'players without a prediction');
select throws_ok($$select * from admin_list_players('', 'everything')$$, '22023', null,
  'an unknown filter is refused');
select results_eq(
  $$select pseudo, rank::int from admin_list_players('zfind')$$,
  $$values ('Lola Zfind', 2), ('Rémi Zfind', 1), ('Éloïse Zfind', null)$$,
  'each has their place in the general ranking, none without points');
select results_eq(
  $$select pseudo, rank::int from admin_list_players(p_player => 'ababab13-0000-0000-0000-000000000002')$$,
  $$values ('Lola Zfind', 2)$$, 'one player is read alone, with the same rank');

-- The counters.
select results_eq(
  $$select c.reported - b.reported, c.blocked - b.blocked, c.to_handle - b.to_handle
    from admin_player_counts() c, before_counts b$$,
  $$values (1::bigint, 1::bigint, 2::bigint)$$,
  'one more reported player, one more suspended, one league and one reaction to handle');
select results_eq(
  $$select c.total::int, c.reported::int, c.blocked::int, c.fresh::int, c.idle::int, c.no_prediction::int
    from admin_player_counts() c$$,
  $$select (select count(*)::int from admin_list_players()),
           (select count(*)::int from admin_list_players('', 'reported')),
           (select count(*)::int from admin_list_players('', 'blocked')),
           (select count(*)::int from admin_list_players('', 'fresh')),
           (select count(*)::int from admin_list_players('', 'idle')),
           (select count(*)::int from admin_list_players('', 'no_prediction'))$$,
  'each counter is the length of its list');

-- The search by e-mail.
select is(admin_find_player_by_email(' LOLA.zfind@Example.test '),
  'ababab13-0000-0000-0000-000000000002'::uuid, 'the whole address finds the player, whatever the case');
select is(admin_find_player_by_email('lola.zfind@example'), null, 'a part of the address finds nobody');
select is(admin_find_player_by_email('%zfind@example.test'), null, 'nor does a wildcard');
select is(admin_find_player_by_email(''), null, 'nor does an empty address');
select is(admin_find_player_by_email('no-profile.zfind@example.test'), null,
  'nor does an account without a player');
select is(
  (select count(*)::int from admin_actions where action = 'search_email'
     and admin_id = 'ababab13-0000-0000-0000-000000000001'), 5, 'each search is a line of the log');
select results_eq(
  $$select payload from admin_actions where action = 'search_email'
     and admin_id = 'ababab13-0000-0000-0000-000000000001' and payload ? 'player'$$,
  $$values ('{"player": "ababab13-0000-0000-0000-000000000002", "pseudo": "Lola Zfind"}'::jsonb)$$,
  'the line says which player was found');
select is(
  (select count(*)::int from admin_actions where action = 'search_email'
     and admin_id = 'ababab13-0000-0000-0000-000000000001'
     and to_jsonb(admin_actions)::text ~* '@|example|wildcard'), 0,
  'the address searched is never written, found or not');
select throws_ok(
  $$select admin_find_player_by_email(repeat('a', 250) || '@example.test')$$, '22023', null,
  'an address too long is refused');

-- Ten searches a minute.
select count(admin_find_player_by_email('nobody' || n || '@example.test')) from generate_series(6, 10) n;
select throws_ok($$select admin_find_player_by_email('lola.zfind@example.test')$$, 'FT129', null,
  'the eleventh search of the minute is refused');
select set_config('request.jwt.claims',
  '{"sub":"ababab13-0000-0000-0000-000000000006","role":"authenticated","aal":"aal2"}', true);
select is(admin_find_player_by_email('lola.zfind@example.test'),
  'ababab13-0000-0000-0000-000000000002'::uuid, 'another admin still searches');
select throws_ok(
  $$select admin_log_security_event('search_email', '{"email":"lola.zfind@example.test"}')$$,
  '22023', null, 'nobody writes a line of e-mail search by hand');
select lives_ok($$select admin_log_security_event('admin_sign_in')$$,
  'the other security events are still written');

select * from finish();
rollback;
