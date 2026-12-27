-- pgTAP: the attacks of the v0.71.1 break check (#2676) the database pushes back, on its four
-- fixes: reported pseudos (#2672), creator of the official league (#2673), badges of a suspended
-- player (#2674), dismissed leagues (#2675). What the tests of these issues already replay is not
-- here. Rolled back at the end.
begin;
select plan(45);

-- 1 is the admin, 2 the player who cheats, 3 and 4 are others, 5 has not come for 90 days.
create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('c2676000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
-- Signed in with a live session; p_extra: what a forged token would add.
create function pg_temp.act_as(p_n int, p_extra jsonb default '{}') returns void language sql as $$
  select set_config('request.jwt.claims', (jsonb_build_object('sub', pg_temp.p(p_n),
    'session_id', pg_temp.p(p_n), 'role', 'authenticated', 'aal', 'aal2') || p_extra)::text, true)
$$;
-- Runs a request as the caller; its error code, « ok » without one.
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
-- Player 2 takes a pseudo by a direct write, then the admin is back; the error code, or « ok ».
create function pg_temp.becomes(p_pseudo text) returns text language plpgsql as $$
declare v_code text;
begin
  perform pg_temp.act_as(2);
  v_code := pg_temp.attempt(format('update profiles set pseudo = %L where id = pg_temp.p(2)', p_pseudo));
  perform pg_temp.act_as(1);
  return v_code;
end $$;
-- The players whose report on this player or this league waits, as the queue counts them.
create function pg_temp.waiting(p_kind text, p_n int) returns int
language sql security definer as $$
  select coalesce(sum(players), 0)::int from private.waiting_reports
  where kind = p_kind and target_id = pg_temp.p(p_n)
$$;
-- The badge moments of a player, in both feeds.
create function pg_temp.told(p_n int) returns int language sql security definer as $$
  select (select count(*) from public.league_moments where user_id = pg_temp.p(p_n) and kind = 'badge')::int
       + (select count(*) from public.manager_moments where user_id = pg_temp.p(p_n) and kind = 'badge')::int
$$;
create function pg_temp.publish(p_n int) returns int language sql as $$
  select publish_my_badge_moments(jsonb_build_array(jsonb_build_object(
    'key', 'badge:' || pg_temp.p(p_n) || ':foudre:gold', 'badge', 'foudre', 'level', 'gold')))
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int, jsonb), pg_temp.attempt(text),
  pg_temp.becomes(text), pg_temp.waiting(text, int), pg_temp.told(int), pg_temp.publish(int)
  to authenticated;

-- The migration may have made one: it is set aside.
update leagues set is_official = false where is_official;
insert into auth.users (id, email, last_sign_in_at)
select pg_temp.p(n), 'casse711-' || n || '@example.test',
       now() - case when n = 5 then interval '90 days' else interval '0' end
from generate_series(1, 5) n;
insert into auth.sessions (id, user_id) select pg_temp.p(n), pg_temp.p(n) from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin, created_at)
select pg_temp.p(n), 'Casse711 ' || n, now(), n = 1,
       case when n = 1 then '2000-01-01' else now() - interval '100 days' end
from generate_series(1, 5) n;
insert into competitions (id, slug, name, starts_on, ends_on)
values (pg_temp.p(1), 'casse711', 'Meeting Casse711', current_date + 30, current_date + 30);
-- League 2 is the official one of player 2; 3 belongs to player 3, 5 to the inactive player 5.
insert into leagues (id, name, owner_id, is_public, is_official) values
  (pg_temp.p(2), 'Officielle711', pg_temp.p(2), true, false),
  (pg_temp.p(3), 'Ligue Casse711', pg_temp.p(3), true, false),
  (pg_temp.p(5), 'Ligue Endormie711', pg_temp.p(5), true, false);
update leagues set is_official = true where id = pg_temp.p(2);
insert into league_members (league_id, user_id, role) values
  (pg_temp.p(2), pg_temp.p(2), 'owner'), (pg_temp.p(2), pg_temp.p(3), 'member'),
  (pg_temp.p(3), pg_temp.p(3), 'owner'), (pg_temp.p(3), pg_temp.p(2), 'member'),
  (pg_temp.p(5), pg_temp.p(5), 'owner'), (pg_temp.p(5), pg_temp.p(4), 'member');
insert into manager_leagues (id, name, owner_id, rules, competition_ids)
values (pg_temp.p(3), 'Manager Casse711', pg_temp.p(3), '{"budget": 100}', array[pg_temp.p(1)]);
insert into manager_members (league_id, user_id)
values (pg_temp.p(3), pg_temp.p(3)), (pg_temp.p(3), pg_temp.p(2));
insert into user_badges (user_id, badge_code, level) values (pg_temp.p(2), 'foudre', 'gold');
create temp table lines (step text primary key, id uuid);
grant all on lines to authenticated;
set local role authenticated;

-- 1. A reported pseudo, there and back ----------------------------------------------------------------
select pg_temp.act_as(3);
select report_pseudo('Casse711 2', 'offensive');
select is_empty($$
  select name from (values
    ('Cyrillic letter', U&'\0421asse711 2'), ('zero width space', U&'Casse711\200B 2'),
    ('no-break space', U&'Casse711\00A02'), ('soft hyphen', U&'Casse\00AD711 2'),
    ('full width letter', U&'\FF23asse711 2'), ('small capital', U&'\1D04asse711 2'),
    ('accent apart', U&'C\0336asse711 2'), ('variation sign', U&'Casse711 2\FE0F'),
    ('Arabic digit', U&'Casse711 \0662')) v(name, pseudo)
  where pg_temp.becomes(pseudo) = 'ok'$$,
  'no look-alike nor invisible character, by a direct write, leaves the queue');
select is(pg_temp.waiting('pseudo', 2), 1, 'the report still waits');
select is(pg_temp.becomes('Sage711'), 'ok', 'player 2 takes another pseudo');
select is(pg_temp.waiting('pseudo', 2), 0, 'which nobody reported');
select pg_temp.act_as(3);
select report_pseudo('Sage711', 'offensive');
select pg_temp.act_as(1);
insert into lines values ('other',
  (admin_decide_report('pseudo', pg_temp.p(2), 'dismiss') ->> 'line')::uuid);
select is(pg_temp.becomes('CASSE711_2'), 'ok', 'then the first one, written otherwise');
select is(pg_temp.waiting('pseudo', 2), 1,
  'its report waits again: dismissing the other pseudo did not handle it');

-- Handled, then undone while the player has the other pseudo.
insert into lines values ('first',
  (admin_decide_report('pseudo', pg_temp.p(2), 'dismiss') ->> 'line')::uuid);
select is(pg_temp.becomes('Sage711'), 'ok', 'handled, the player leaves it once more');
select is(pg_temp.attempt($$select admin_undo_action((select id from lines where step = 'first'))$$),
  'ok', 'a dismissal is undone after a change of pseudo');
select is(pg_temp.waiting('pseudo', 2), 0, 'without a report on the pseudo of now');
select is(pg_temp.becomes('Casse711 2'), 'ok', 'and comes back to it');
select is(pg_temp.waiting('pseudo', 2), 1, 'the pseudo of then waits when it comes back');

-- Replaced, then changed by the player: « Annuler » does not give it back.
insert into lines values ('replaced',
  (admin_decide_report('pseudo', pg_temp.p(2), 'warn', 'Motif') ->> 'line')::uuid);
select is(pg_temp.becomes('Sage711'), 'ok', 'a player renamed by the admin chooses another pseudo');
select is(pg_temp.becomes('Cässe711.2'), 'FT132', 'a replaced pseudo is refused after a detour');
select is(pg_temp.attempt($$select admin_undo_action((select id from lines where step = 'replaced'))$$),
  'FT070', 'its replacement is not undone over the choice of the player');
select is((select count(*)::int from player_sanctions where user_id = pg_temp.p(2)), 1,
  'and the warning stays');

-- 2. The creator of the official league ------------------------------------------------------------------
select pg_temp.act_as(2, '{"is_admin": true, "user_metadata": {"is_admin": true},
                           "app_metadata": {"is_admin": true, "role": "service_role"}}');
select is(pg_temp.attempt('select remove_league_member(pg_temp.p(2), pg_temp.p(3))'), '42501',
  'a token that says « admin » removes nobody');
select is(pg_temp.attempt('select transfer_league(pg_temp.p(2), pg_temp.p(3))'), '42501',
  'nor hands the league over');
select pg_temp.act_as(2);
select is(pg_temp.attempt('select admin_set_official_league(pg_temp.p(2), false)'), '42501',
  'the creator does not take the status off to get the rights back');
update leagues set is_official = false, name = 'Changée711', owner_id = pg_temp.p(3)
where id = pg_temp.p(2);
delete from league_memberships where league_id = pg_temp.p(2);
delete from league_members where league_id = pg_temp.p(2);
delete from leagues where id = pg_temp.p(2);
reset role;
select is((select l.name || ' ' || l.is_official || ' ' || (l.owner_id = pg_temp.p(2)) || ' '
                  || (select count(*) from league_members where league_id = l.id)
           from leagues l where l.id = pg_temp.p(2)), 'Officielle711 true true 2',
  'nor changes anything by writing in the tables');
set local role authenticated;
select is_empty($$
  select call from unnest(array[
    'private.runs_league(pg_temp.p(2))', 'private.delete_account(pg_temp.p(3))',
    'private.hand_league_over(pg_temp.p(2), pg_temp.p(2), pg_temp.p(3))',
    'private.handle_league_reports(pg_temp.p(2), null, null)']) call
  where pg_temp.attempt('select ' || call) <> '42501'$$, 'the functions behind are closed');

-- The status that goes and comes back by « Annuler » takes the rights along.
select pg_temp.act_as(1);
insert into lines
select 'moved', (admin_set_official_league(pg_temp.p(3), true) ->> 'line')::uuid;
select pg_temp.act_as(3);
select is(pg_temp.attempt('select remove_league_member(pg_temp.p(3), pg_temp.p(2))'), '42501',
  'the creator of the league that got the status loses the rights');
select pg_temp.act_as(1);
select admin_undo_action((select id from lines where step = 'moved'));
select pg_temp.act_as(2);
select is(pg_temp.attempt('select transfer_league(pg_temp.p(2), pg_temp.p(3))'), '42501',
  'undone, so does the creator of the former one again');
select pg_temp.act_as(3);
select is(pg_temp.attempt('select transfer_league(pg_temp.p(3), pg_temp.p(2))'), 'ok',
  'and the other runs theirs');
select pg_temp.act_as(2);
select transfer_league(pg_temp.p(3), pg_temp.p(3));

-- A naming undone after its former admin left.
select pg_temp.act_as(1);
insert into lines values ('named', admin_set_league_admin(pg_temp.p(5), pg_temp.p(4)));
select pg_temp.act_as(5);
select leave_league(pg_temp.p(5));
select pg_temp.act_as(1);
select is(pg_temp.attempt($$select admin_undo_action((select id from lines where step = 'named'))$$),
  'FT070', 'a naming is not undone towards somebody who left');

-- 3. A suspended player ------------------------------------------------------------------------------------
select admin_suspend_player(pg_temp.p(2), '7_days', 'Motif');
select pg_temp.act_as(2);
select is(pg_temp.publish(2), 0, 'suspended for 7 days, player 2 publishes no badge');
select is(pg_temp.attempt(format('insert into %I (league_id, key, kind, user_id)
    values (pg_temp.p(3), ''badge:x'', ''badge'', pg_temp.p(2))', feed)), '42501',
  'nor writes it straight into ' || feed)
from unnest(array['league_moments', 'manager_moments']) feed;
select pg_temp.act_as(1);
select admin_lift_suspension(pg_temp.p(2));
select admin_suspend_player(pg_temp.p(2), 'for_good', 'Motif');
select pg_temp.act_as(2);
select is(pg_temp.publish(2), 0, 'nor suspended for good');
select is(pg_temp.told(2), 0, 'neither feed tells anything');
select pg_temp.act_as(1);
select admin_lift_suspension(pg_temp.p(2));
select pg_temp.act_as(2);
select is(pg_temp.publish(2), 3, 'the suspension over, the badge goes to the three feeds');
select is(pg_temp.publish(2), 0, 'once');
select pg_temp.act_as(1);
select admin_suspend_player(pg_temp.p(2), 'for_good', 'Motif');
select pg_temp.act_as(2);
select is(pg_temp.attempt('select leave_league(pg_temp.p(3))'), 'ok',
  'suspended for good, player 2 still leaves a league');
reset role;
select is((select count(*)::int from league_moments
           where league_id = pg_temp.p(3) and user_id = pg_temp.p(2) and kind = 'member_left'), 1,
  'and the league is told');
set local role authenticated;
select pg_temp.act_as(2);
select is(pg_temp.attempt('select leave_league(pg_temp.p(2))'), 'FT138',
  'but not the official league they created');

-- Alone in it, they still delete their account, and the league stays.
select pg_temp.act_as(3);
select leave_league(pg_temp.p(2));
select pg_temp.act_as(2);
select is(pg_temp.attempt('select delete_my_account()'), 'ok',
  'a suspended creator alone in the official league deletes their account');
reset role;
select is((select owner_id from leagues where id = pg_temp.p(2) and is_official), pg_temp.p(1),
  'the official league goes to the admin');

-- 4. A dismissed league --------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act_as(4);
select report_league(pg_temp.p(3));
select is(pg_temp.attempt('select dismissed_name from private.handled_league_reports'), '42501',
  'a player does not read the handled reports');
select pg_temp.act_as(3);
update leagues set name = 'Autre nom 711' where id = pg_temp.p(3);
select is((select name from leagues where id = pg_temp.p(3)), 'Ligue Casse711',
  'nor renames their league to be reported anew');
select pg_temp.act_as(1);
insert into lines values ('league',
  (admin_decide_report('league', pg_temp.p(3), 'dismiss') ->> 'line')::uuid);
select admin_rename_league(pg_temp.p(3), 'Ligue Neuve711');
select is(pg_temp.attempt($$select admin_undo_action((select id from lines where step = 'league'))$$),
  'FT070', 'a dismissal is not undone once the league has another name');
select is(pg_temp.waiting('league', 3), 0, 'its report does not land on the new name');
select admin_rename_league(pg_temp.p(3), 'Ligue Casse711');
select pg_temp.act_as(4);
select report_league(pg_temp.p(3));
select is(pg_temp.waiting('league', 3), 0,
  'the dismissed name back, the same player still does not bring it into the queue');
select pg_temp.act_as(1);
select is(pg_temp.attempt($$select admin_undo_action((select id from lines where step = 'league'))$$),
  'ok', 'the dismissal can be undone again');
select is(pg_temp.waiting('league', 3), 1, 'and its report waits');
select is(pg_temp.attempt($$select admin_undo_action((select id from lines where step = 'league'))$$),
  'FT069', 'once');
select is(pg_temp.waiting('league', 3), 1, 'never twice');

select * from finish();
rollback;
