-- pgTAP: the queue of the reports, handled one after another by the admin (#1925).
-- Players: 1 admin, 2 Kiko (reported), 3 Gina and 4 Milo (who report), 5 another admin (reported).
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(68);

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('19250000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- What the tables hold, whoever asks.
create function pg_temp.league_name(p_n int) returns text language sql security definer as $$
  select name from public.leagues where id = pg_temp.p(p_n)
$$;
create function pg_temp.hidden(p_n int) returns boolean language sql security definer as $$
  select hidden_at is not null from public.moment_reactions where id = pg_temp.p(p_n)
$$;
create function pg_temp.sanctions(p_n int) returns text language sql security definer as $$
  select coalesce(string_agg(kind || ':' || reason, ', ' order by kind, reason), '')
  from public.player_sanctions where user_id = pg_temp.p(p_n)
$$;
-- The report that comes first among those on one author.
create function pg_temp.first(p_n int) returns jsonb language sql as $$
  select admin_next_report(pg_temp.p(p_n)) -> 'report'
$$;
create function pg_temp.waiting(p_n int) returns int language sql as $$
  select (admin_next_report(pg_temp.p(p_n)) ->> 'left')::int
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int), pg_temp.league_name(int),
  pg_temp.hidden(int), pg_temp.sanctions(int), pg_temp.first(int), pg_temp.waiting(int)
  to authenticated, anon;

insert into auth.users (id, email)
select pg_temp.p(n), 'queue' || n || '-1925@example.test' from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), (array['Admin1925', 'Kiko du 1925', 'Gina1925', 'Milo1925', 'Ex1925'])[n],
       now(), n in (1, 5)
from generate_series(1, 5) n;
-- League 6 is Kiko's, 7 the other admin's.
insert into leagues (id, name, owner_id, is_public) values
  (pg_temp.p(6), 'Ligue douteuse', pg_temp.p(2), true),
  (pg_temp.p(7), 'Ligue de l''admin', pg_temp.p(5), true);
insert into league_members (league_id, user_id, role)
select pg_temp.p(6), pg_temp.p(n), (case n when 2 then 'owner' else 'member' end)::league_role
from generate_series(2, 4) n;
insert into league_moments (league_id, key, kind, user_id)
values (pg_temp.p(6), 'streak:1925', 'streak', pg_temp.p(3));
insert into moment_reactions (id, league_id, moment_key, user_id, kind, code)
values (pg_temp.p(8), pg_temp.p(6), 'streak:1925', pg_temp.p(2), 'message', 'rematch');

-- 1. Rights --------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select admin_next_report()$$, '42501', null, 'a visitor reads no report');
select throws_ok($$select admin_decide_report('league', pg_temp.p(6), 'dismiss')$$, '42501', null,
  'nor decides');
reset role;
set local role authenticated;
select pg_temp.act_as(3);
select throws_ok($$select admin_next_report()$$, '42501', null, 'a player reads no report');
select throws_ok($$select admin_decide_report('league', pg_temp.p(6), 'warn', 'Motif')$$, '42501',
  null, 'a player sanctions nobody');
select throws_ok($$select admin_decide_report('pseudo', pg_temp.p(2), 'dismiss')$$, '42501', null,
  'nor dismisses a report');
select throws_ok($$select * from private.handled_league_reports$$, '42501', null,
  'nor reads the reports already handled');

-- Three things of Kiko are reported: the message by two players.
select report_league(pg_temp.p(6));
select report_league(pg_temp.p(7));
select report_moment_reaction(pg_temp.p(8));
select report_pseudo('Kiko du 1925', 'impersonation');
select pg_temp.act_as(4);
select report_moment_reaction(pg_temp.p(8));

-- 2. What the admin reads ------------------------------------------------------------------------
select pg_temp.act_as(1);
select is(pg_temp.waiting(2), 3, 'three things of one author wait');
select is((admin_next_report() ->> 'left')::bigint, (select to_handle from admin_player_counts()),
  'the whole queue holds what the players'' page counts');
select results_eq(
  $$select r ->> 'kind', r ->> 'id', r ->> 'code', r ->> 'league', r ->> 'moment',
           (r ->> 'players')::int
    from pg_temp.first(2) r$$,
  $$values ('message', pg_temp.p(8)::text, 'rematch', 'Ligue douteuse', 'streak', 2)$$,
  'the most reported comes first: what, where and by how many players');
select is(pg_temp.first(2) -> 'author' ->> 'pseudo', 'Kiko du 1925', 'with its author');
select is(pg_temp.first(2) -> 'author' ->> 'warnings', '0', 'and their history');
select ok(admin_next_report(pg_temp.p(2))::text !~ (pg_temp.p(3) || '|' || pg_temp.p(4)),
  'never who reported');

-- 3. What is refused -----------------------------------------------------------------------------
select throws_ok($$select admin_decide_report('message', pg_temp.p(8), 'warn', ' ')$$, '22023', null,
  'a sanction needs a reason');
select throws_ok($$select admin_decide_report('message', pg_temp.p(8), 'ban', 'Motif')$$, '22023',
  null, 'an unknown decision');
select throws_ok($$select admin_decide_report('message', pg_temp.p(8), null, 'Motif')$$, '22023',
  null, 'a missing one');
select throws_ok($$select admin_decide_report('photo', pg_temp.p(8), 'dismiss')$$, '22023', null,
  'an unknown kind');
select throws_ok($$select admin_decide_report('pseudo', pg_temp.p(2), 'suspend', 'Motif')$$,
  '22023', null, 'a reported pseudo is replaced or left, never suspended for');
select throws_ok($$select admin_decide_report('league', pg_temp.p(9), 'dismiss')$$, 'FT134', null,
  'an unknown league has nothing to handle');
select throws_ok($$select admin_decide_report('pseudo', pg_temp.p(3), 'warn', 'Motif')$$, 'FT134',
  null, 'nobody is sanctioned without a report');
select throws_ok($$select admin_decide_report('league', pg_temp.p(7), 'warn', 'Motif')$$, 'P0002',
  null, 'an admin is not sanctioned');
select is(pg_temp.league_name(7), 'Ligue de l''admin', 'and their league stays as it was');
select is(pg_temp.sanctions(2), '', 'nothing happened to the player');

-- 4. A message hidden, its author warned -----------------------------------------------------------
create temp table line (name text primary key, done jsonb);
select lives_ok($$insert into line
  values ('warn', admin_decide_report('message', pg_temp.p(8), 'warn', ' Message déplacé '))$$,
  'the admin hides a message and warns its author');
select ok(pg_temp.hidden(8), 'the message is hidden');
select is(pg_temp.sanctions(2), 'warning:Message déplacé', 'the author is warned, with the reason');
select is(pg_temp.waiting(2), 2, 'the queue moves on');
select throws_ok($$select admin_decide_report('message', pg_temp.p(8), 'warn', 'Message déplacé')$$,
  'FT134', null, 'a double tap is refused');
select is(pg_temp.sanctions(2), 'warning:Message déplacé', 'and warns once');
select results_eq(
  $$select action, before, after, reversible, reason from admin_actions
    where id = (select (done ->> 'line')::uuid from line where name = 'warn')$$,
  $$values ('moderate_player', '{"hidden": false, "warnings": 0}'::jsonb,
            '{"hidden": true, "warnings": 1}'::jsonb, true, 'Message déplacé')$$,
  'one line of the Historique for both');
select pg_temp.act_as(2);
select is((select reason from my_sanctions()), 'Message déplacé', 'the player reads why');

select pg_temp.act_as(1);
select lives_ok(format('select admin_undo_action(%L)',
  (select done ->> 'line' from line where name = 'warn')), 'it is undone');
select ok(not pg_temp.hidden(8), 'the message is back');
select is(pg_temp.sanctions(2), '', 'the warning is gone with it');
select is((pg_temp.first(2) ->> 'players')::int, 2, 'and its two reports wait again, first');
select is((select payload ->> 'action' from admin_actions where undoes =
  (select (done ->> 'line')::uuid from line where name = 'warn')), 'undo_warn',
  'the undoing is a line of its own');
select throws_ok(format('select admin_undo_action(%L)',
  (select done ->> 'line' from line where name = 'warn')), 'FT069', null, 'undone once');

-- 5. A repeat offender ----------------------------------------------------------------------------
insert into line values ('suspend', admin_decide_report('message', pg_temp.p(8), 'suspend', 'Récidive'));
select is(pg_temp.sanctions(2), 'suspension:Récidive', 'the author is suspended instead');
reset role;
select is((select ends_at - starts_at from player_sanctions where user_id = pg_temp.p(2)),
  interval '7 days', 'for 7 days');
set local role authenticated;
select is(pg_temp.first(2) -> 'author' ->> 'suspended', 'true', 'the next report says so');
select throws_ok($$select admin_decide_report('league', pg_temp.p(6), 'suspend', 'Motif')$$, 'FT130',
  null, 'not suspended twice');
select is(pg_temp.league_name(6), 'Ligue douteuse', 'nor half handled');

-- Undone in one go, or not at all.
select admin_lift_suspension(pg_temp.p(2));
select throws_ok(format('select admin_undo_action(%L)',
  (select done ->> 'line' from line where name = 'suspend')), 'FT070', null,
  'not undone once the suspension was lifted');
select ok(pg_temp.hidden(8), 'the message then stays hidden');
reset role;
delete from player_sanctions where user_id = pg_temp.p(2);
-- The author sent another message under the same moment since.
insert into line select 'resent', jsonb_build_object('line', gen_random_uuid());
update moment_reactions set hidden_at = null where id = pg_temp.p(8);
update moment_reaction_reports set dismissed_at = null where reaction_id = pg_temp.p(8);
set local role authenticated;
update line set done = admin_decide_report('message', pg_temp.p(8), 'warn', 'Motif')
where name = 'resent';
select pg_temp.act_as(2);
select send_moment_message(pg_temp.p(6), 'streak:1925', 'bad_luck');
select pg_temp.act_as(1);
select throws_ok(format('select admin_undo_action(%L)',
  (select done ->> 'line' from line where name = 'resent')), 'FT070', null,
  'not undone once the author sent another message in its place');

-- 6. A league renamed, its owner warned ------------------------------------------------------------
insert into line values ('league', admin_decide_report('league', pg_temp.p(6), 'warn', 'Nom déplacé'));
select matches(pg_temp.league_name(6), '^Ligue [0-9]{4}$', 'the league gets a neutral name');
select is((select done ->> 'renamed' from line where name = 'league'), pg_temp.league_name(6),
  'told to the admin');
select is(pg_temp.sanctions(2), 'warning:Motif, warning:Nom déplacé', 'its owner is warned');
select is((select (report_count)::int from admin_list_leagues() where league_id = pg_temp.p(6)), 0,
  'its reports are handled');
select throws_ok($$select admin_decide_report('league', pg_temp.p(6), 'warn', 'Nom déplacé')$$,
  'FT134', null, 'a double tap is refused');
-- Reported again under its new name, before the undoing.
select pg_temp.act_as(3);
select report_league(pg_temp.p(6));
select pg_temp.act_as(1);
select lives_ok(format('select admin_undo_action(%L)',
  (select done ->> 'line' from line where name = 'league')), 'it is undone');
select is(pg_temp.league_name(6), 'Ligue douteuse', 'the name is back');
select is(pg_temp.sanctions(2), 'warning:Motif', 'the warning is gone');
select is((select (report_count)::int from admin_list_leagues() where league_id = pg_temp.p(6)), 1,
  'its report waits again, once');
insert into line values ('renamed', admin_decide_report('league', pg_temp.p(6), 'warn', 'Nom déplacé'));
select admin_rename_league(pg_temp.p(6), 'Ligue du jeudi');
select throws_ok(format('select admin_undo_action(%L)',
  (select done ->> 'line' from line where name = 'renamed')), 'FT070', null,
  'not undone once the league was renamed again');

-- 7. An admin's league: renamed, nobody sanctioned ---------------------------------------------------
select is(pg_temp.first(5) -> 'author' ->> 'is_admin', 'true', 'the queue tells an admin''s league');
insert into line values ('content', admin_decide_report('league', pg_temp.p(7), 'content'));
select matches(pg_temp.league_name(7), '^Ligue [0-9]{4}$', 'it is renamed');
select is(pg_temp.sanctions(5), '', 'without a sanction');
select admin_undo_action((select (done ->> 'line')::uuid from line where name = 'content'));
select is(pg_temp.league_name(7), 'Ligue de l''admin', 'and undone');

-- 8. « Rien à reprocher » ----------------------------------------------------------------------------
insert into line values ('dismiss', admin_decide_report('league', pg_temp.p(7), 'dismiss'));
select is(pg_temp.waiting(5), 0, 'the report waits no more');
select is(pg_temp.league_name(7), 'Ligue de l''admin', 'nothing changes');
select admin_undo_action((select (done ->> 'line')::uuid from line where name = 'dismiss'));
select is(pg_temp.waiting(5), 1, 'undone, it waits again');

insert into line values ('pseudo', admin_decide_report('pseudo', pg_temp.p(2), 'dismiss'));
select is(pg_temp.waiting(2), 0, 'a pseudo left as it is');
select admin_undo_action((select (done ->> 'line')::uuid from line where name = 'pseudo'));
select is(pg_temp.first(2) ->> 'code', 'impersonation', 'undone, with the reason given');

-- 9. A pseudo replaced -------------------------------------------------------------------------------
insert into line values ('rename', admin_decide_report('pseudo', pg_temp.p(2), 'warn', 'Pseudo trompeur'));
select matches((select done ->> 'renamed' from line where name = 'rename'), '^Joueur_[0-9]{4}$',
  'the pseudo is replaced');
select is(pg_temp.waiting(2), 0, 'its reports go with it');
select throws_ok($$select admin_decide_report('pseudo', pg_temp.p(2), 'warn', 'Pseudo trompeur')$$,
  'FT134', null, 'a double tap is refused');
select admin_undo_action((select (done ->> 'line')::uuid from line where name = 'rename'));
select is(pg_temp.first(2) ->> 'kind', 'pseudo', 'undone, the pseudo and its report are back');

-- 10. A report whose thing is gone cannot come back ----------------------------------------------------
insert into line values ('gone', admin_decide_report('league', pg_temp.p(7), 'dismiss'));
select admin_delete_league(pg_temp.p(7));
select throws_ok(format('select admin_undo_action(%L)',
  (select done ->> 'line' from line where name = 'gone')), 'FT070', null,
  'nothing to undo on a league deleted since');

select * from finish();
rollback;
