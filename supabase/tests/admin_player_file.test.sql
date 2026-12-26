-- pgTAP: the player's file of the back-office (#1324): who reads it, what it holds, what it never
-- holds; a suspension with an end shows in the list; an account is deleted with a reason.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(29);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('13240000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.act_as(n int, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int, text) to authenticated, anon;

-- 1 the admin, 2 the player of the file, 3 and 4 other players.
insert into auth.users (id, email, email_confirmed_at, last_sign_in_at)
select pg_temp.p(n), 'file' || n || case n when 3 then '@example.test.invalid' else '@example.test' end,
       case when n <> 3 then now() end, now() - interval '1 day'
from generate_series(1, 4) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), (array['Admin1324', 'Fiche1324', 'Tiers1324', 'Autre1324'])[n], now(), n = 1
from generate_series(1, 4) n;

-- Seven predictions on coming events, the first one scored.
insert into competitions (slug, name, starts_on, ends_on)
values ('test-file-1324', 'Meeting de la fiche', current_date + 10, current_date + 11);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, 'test-file-1324-' || n, '100 m', 'F', now() + interval '10 days', now() + interval '10 days'
from competitions c, generate_series(1, 7) n where c.slug = 'test-file-1324';
insert into athletes (slug, name, country_code, gender)
select 'test-file-1324-' || n, 'Athlète Fiche ' || n, 'FRA', 'F' from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, athletes a
where e.slug like 'test-file-1324-%' and a.slug like 'test-file-1324-%';
insert into predictions (user_id, event_id, competition_id, p1, p2, p3, created_at, updated_at)
select pg_temp.p(2), e.id, e.competition_id,
       (select id from athletes where slug = 'test-file-1324-1'),
       (select id from athletes where slug = 'test-file-1324-2'),
       (select id from athletes where slug = 'test-file-1324-3'),
       now() - interval '1 hour' * right(e.slug, 1)::int,
       now() - interval '1 hour' * right(e.slug, 1)::int
from events e where e.slug like 'test-file-1324-%';
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select pg_temp.p(2), competition_id, id, 'prediction', 14, 'prediction'
from events where slug = 'test-file-1324-1';

-- A league the player created, reported by two players; a Manager team of two; a trophy.
insert into leagues (id, name, owner_id) values
  ('13241111-0000-0000-0000-000000000001', 'Ligue Fiche', pg_temp.p(2));
insert into league_reports (league_id, user_id) values
  ('13241111-0000-0000-0000-000000000001', pg_temp.p(3)),
  ('13241111-0000-0000-0000-000000000001', pg_temp.p(4));
insert into manager_leagues (id, name, owner_id, rules)
select '13242222-0000-0000-0000-000000000001', 'Manager Fiche', pg_temp.p(3), public_manager_rules();
insert into manager_members (league_id, user_id) values
  ('13242222-0000-0000-0000-000000000001', pg_temp.p(2)),
  ('13242222-0000-0000-0000-000000000001', pg_temp.p(3));
insert into trophies (user_id, season, kind, metal) values (pg_temp.p(2), 2025, 'general', 'gold');
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
values ('https://push.example.test/1324', pg_temp.p(2), 'k', 'a');
insert into reminder_settings (user_id, frenchtrack) values (pg_temp.p(2), false);
insert into auth.sessions (id, user_id, created_at, updated_at, ip, user_agent)
values (gen_random_uuid(), pg_temp.p(2), now(), now(), '192.0.2.24', 'Navigateur/1.0');

-- Who may not -------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select admin_player_file(pg_temp.p(2))$$, '42501', null,
  'a visitor reads no file');
select throws_ok($$select admin_delete_player(pg_temp.p(2), 'Spam')$$, '42501', null,
  'nor deletes an account');
set local role authenticated;
select pg_temp.act_as(2);
select throws_ok($$select admin_player_file(pg_temp.p(2))$$, '42501', null,
  'a player does not read their own file');
select throws_ok($$select admin_player_file(pg_temp.p(9))$$, '42501', null,
  'nor learns whether an account exists');
select throws_ok($$select admin_delete_player(pg_temp.p(3), 'Spam')$$, '42501', null,
  'nor deletes another account');
select pg_temp.act_as(1, 'aal1');
select throws_ok($$select admin_player_file(pg_temp.p(2))$$, '42501', null,
  'an admin without the second factor reads no file');

-- The file ----------------------------------------------------------------------------------------
select pg_temp.act_as(1);
create temp table file as select admin_player_file(pg_temp.p(2)) as j;
select is(admin_player_file(pg_temp.p(9)), null, 'an unknown player has no file');
select is((select jsonb_array_length(j -> 'predictions') from file), 5,
  'the latest five predictions');
select is((select j #>> '{predictions,0,points}' from file), '14', 'the last one first, with its points');
select is((select j #>> '{predictions,1,points}' from file), null, 'the others wait for their result');
select ok((select not (j::text like '%Athlète Fiche%') from file), 'the podium itself is not shown');
select is((select j -> 'owned_leagues' from file), '["13241111-0000-0000-0000-000000000001"]'::jsonb,
  'the leagues they run');
select is((select jsonb_array_length(j #> '{manager_teams,0,members}') from file), 2,
  'the Manager team, with the players of its league');
select is((select j #>> '{manager_teams,0,athletes}' from file), '0', 'and its athletes');
select is((select j #>> '{trophies,0,metal}' from file), 'gold', 'the trophies');
select is((select j #>> '{reports,0,players}' from file), '2',
  'one report for the league, by two players');
select ok((select not (j -> 'reports')::text like '%' || pg_temp.p(4) || '%' from file),
  'never who reported');
select is((select (j -> 'support') - 'last_sign_in_at' from file),
  '{"email_confirmed": true, "demo": true, "notified": true, "reminders": {"forgotten": true,
    "eveningResults": true, "manager": true, "league": true, "trashTalk": true,
    "frenchtrack": false}}'::jsonb,
  'what helps to answer a player');
select ok((select j::text !~ '@|192\.0\.2|Navigateur|push\.example' from file),
  'never the address, the IP address nor the device');
select is((admin_player_file(pg_temp.p(3)) -> 'support') - 'last_sign_in_at',
  '{"email_confirmed": false, "demo": false, "notified": false, "reminders": null}'::jsonb,
  'a real account, not confirmed, that never set its reminders');

-- A suspension with an end ------------------------------------------------------------------------
select admin_suspend_player(pg_temp.p(2), '7_days', 'Spam');
select is((select (suspended, blocked)::text from admin_list_players(p_player => pg_temp.p(2))),
  '(t,f)', 'suspended for 7 days: shown so, still in the rankings');
select is((select count(*)::int from admin_list_players('Fiche1324', 'blocked')), 1,
  'and kept by the filter of the suspended players');
select is((select (admin_player_file(pg_temp.p(2)) #> '{sanctions,0}') - 'id' - 'starts_at' - 'ends_at'),
  '{"kind": "suspension", "reason": "Spam", "lifted": false, "running": true}'::jsonb,
  'the file gives the sanction and its reason');
select admin_lift_suspension(pg_temp.p(2));
select is((select suspended from admin_list_players(p_player => pg_temp.p(2))), false,
  'lifted: no longer suspended');

-- Deleting ----------------------------------------------------------------------------------------
select throws_ok($$select admin_delete_player(pg_temp.p(2), '  ')$$, '22023', null,
  'no account is deleted without a reason');
select throws_ok($$select admin_delete_player(pg_temp.p(2), repeat('a', 201))$$, '22023', null,
  'nor with an endless one');
select throws_ok($$select admin_delete_player(pg_temp.p(1), 'Spam')$$, 'P0002', null,
  'nor is the account of an admin');
select lives_ok($$select admin_delete_player(pg_temp.p(2), ' Spam ')$$, 'the admin deletes a player');
reset role;
select is((select (reason, payload ->> 'pseudo', reversible)::text from admin_actions
           where action = 'moderate_player' and payload ->> 'action' = 'delete'
             and payload ->> 'player' = pg_temp.p(2)::text),
  '(Spam,Fiche1324,f)', 'the Historique keeps the reason');

select * from finish();
rollback;
