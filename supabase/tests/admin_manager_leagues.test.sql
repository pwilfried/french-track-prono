-- pgTAP: the back-office Manager leagues and the renaming of a pseudo (#1213): admin only; list
-- with the state, participants with team and budget, rename, remove a participant (never the
-- creator), delete with everything; rename a player with the sign-up rules and a notice.
-- Rolled back at the end.
begin;
select plan(26);

insert into auth.users (id, email) values
  ('b1213000-0000-0000-0000-000000000001', 'admin-mgr@example.test'),
  ('b1213000-0000-0000-0000-000000000002', 'owner-mgr@example.test'),
  ('b1213000-0000-0000-0000-000000000003', 'member-mgr@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('b1213000-0000-0000-0000-000000000001', 'Admin Mgr', now(), true),
  ('b1213000-0000-0000-0000-000000000002', 'Patronne Mgr', now(), false),
  ('b1213000-0000-0000-0000-000000000003', 'Membre Mgr', now(), false);
insert into athletes (id, slug, name, country_code, gender, manager_price) values
  ('b1213000-0000-0000-0000-0000000000a1', 'mgr-admin-une', 'Mgr Admin Une', 'FRA', 'F', 10);
insert into manager_leagues (id, name, owner_id, rules, mercato_opened_at) values
  ('b1213000-0000-0000-0000-0000000000f1', 'Mercato Zm', 'b1213000-0000-0000-0000-000000000002',
   '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 2, "nextHours": 24}}',
   now() - interval '50 hours'),
  ('b1213000-0000-0000-0000-0000000000f2', 'Attente Zm', 'b1213000-0000-0000-0000-000000000002',
   '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 2, "nextHours": 24}}', null);
insert into manager_members (league_id, user_id) values
  ('b1213000-0000-0000-0000-0000000000f1', 'b1213000-0000-0000-0000-000000000002'),
  ('b1213000-0000-0000-0000-0000000000f1', 'b1213000-0000-0000-0000-000000000003'),
  ('b1213000-0000-0000-0000-0000000000f2', 'b1213000-0000-0000-0000-000000000002');
insert into manager_rounds (league_id, round, ends_at) values
  ('b1213000-0000-0000-0000-0000000000f1', 1, now() - interval '2 hours');
insert into manager_awards (league_id, athlete_id, user_id, amount, round) values
  ('b1213000-0000-0000-0000-0000000000f1', 'b1213000-0000-0000-0000-0000000000a1',
   'b1213000-0000-0000-0000-000000000003', 30, 1);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b1213000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select * from admin_list_manager_leagues()$$,
  '42501', null, 'a player cannot list the Manager leagues');
select throws_ok(
  $$select * from admin_manager_league_members('b1213000-0000-0000-0000-0000000000f1')$$,
  '42501', null, 'a player cannot read the participants');
select throws_ok(
  $$select admin_rename_manager_league('b1213000-0000-0000-0000-0000000000f1', 'Pirate')$$,
  '42501', null, 'a player cannot rename a Manager league');
select throws_ok(
  $$select admin_remove_manager_member('b1213000-0000-0000-0000-0000000000f1',
                                       'b1213000-0000-0000-0000-000000000003')$$,
  '42501', null, 'a player cannot remove a participant');
select throws_ok($$select admin_delete_manager_league('b1213000-0000-0000-0000-0000000000f1')$$,
  '42501', null, 'a player cannot delete a Manager league');
select throws_ok(
  $$select admin_rename_player('b1213000-0000-0000-0000-000000000002', 'Joueur1234')$$,
  '42501', null, 'a player cannot rename a player');

select set_config('request.jwt.claims',
  '{"sub":"b1213000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select results_eq(
  $$select owner, member_count::int, mercato_closed_at is null, open_round, season_ended_at is null
    from admin_list_manager_leagues() where name = 'Mercato Zm'$$,
  $$values ('Patronne Mgr', 2, true, 2, true)$$,
  'the list gives the creator, the participants and the round under way');
select is(
  (select round_ends_at > now() from admin_list_manager_leagues() where name = 'Mercato Zm'),
  true, 'the round under way closes later');
select results_eq(
  $$select mercato_opened_at is null, open_round from admin_list_manager_leagues()
    where name = 'Attente Zm'$$,
  $$values (true, null::int)$$,
  'a league whose mercato has not opened has no round');
select results_eq(
  $$select pseudo, is_owner, team_size::int, budget_left
    from admin_manager_league_members('b1213000-0000-0000-0000-0000000000f1')$$,
  $$values ('Patronne Mgr', true, 0, 100), ('Membre Mgr', false, 1, 70)$$,
  'the participants come with their team size and budget left');

select throws_ok(
  $$select admin_rename_manager_league('b1213000-0000-0000-0000-0000000000f1', 'x')$$,
  '22023', null, 'a name too short is refused');
select lives_ok(
  $$select admin_rename_manager_league('b1213000-0000-0000-0000-0000000000f1', '  Ligue   Propre ')$$,
  'the admin renames a Manager league');
select is((select count(*)::int from admin_list_manager_leagues() where name = 'Ligue Propre'), 1,
  'the new name is cleaned and shown');

select throws_ok(
  $$select admin_remove_manager_member('b1213000-0000-0000-0000-0000000000f1',
                                       'b1213000-0000-0000-0000-000000000002')$$,
  '2BP01', null, 'the creator cannot be removed');
select lives_ok(
  $$select admin_remove_manager_member('b1213000-0000-0000-0000-0000000000f1',
                                       'b1213000-0000-0000-0000-000000000003')$$,
  'the admin removes a participant');
select throws_ok(
  $$select admin_remove_manager_member('b1213000-0000-0000-0000-0000000000f1',
                                       'b1213000-0000-0000-0000-000000000003')$$,
  'P0002', null, 'a participant already gone is unknown');

select lives_ok($$select admin_delete_manager_league('b1213000-0000-0000-0000-0000000000f1')$$,
  'the admin deletes a Manager league');
select throws_ok($$select admin_delete_manager_league('b1213000-0000-0000-0000-0000000000f1')$$,
  'P0002', null, 'a league already deleted is unknown');

select throws_ok(
  $$select admin_rename_player('b1213000-0000-0000-0000-000000000003', 'admin mgr')$$,
  '23505', null, 'a pseudo already taken, whatever the case, is refused');
select throws_ok(
  $$select admin_rename_player('b1213000-0000-0000-0000-000000000001', 'Joueur1234')$$,
  'P0002', null, 'an admin is never renamed');
select lives_ok(
  $$select admin_rename_player('b1213000-0000-0000-0000-000000000003', 'Joueur1234')$$,
  'the admin renames a player');

reset role;
select is((select pseudo from profiles where id = 'b1213000-0000-0000-0000-000000000003'),
  'Joueur1234', 'the player has their new pseudo');
select results_eq(
  $$select kind, club_name, new_name from club_notices
    where profile_id = 'b1213000-0000-0000-0000-000000000003'$$,
  $$values ('pseudo_renamed', 'Membre Mgr', 'Joueur1234')$$,
  'the player is told once');
select is((select count(*)::int from manager_awards
           where league_id = 'b1213000-0000-0000-0000-0000000000f1'), 0,
  'the athletes of a deleted league go with it');
select is((select payload->>'deleted' from admin_actions
           where payload->>'game' = 'manager' and payload ? 'deleted'
           order by at desc limit 1),
  'Ligue Propre', 'the deletion is logged');
select is((select payload->>'renamed_to' from admin_actions
           where action = 'moderate_player' and payload->>'action' = 'rename'
           order by at desc limit 1),
  'Joueur1234', 'the renaming of a player is logged');

select * from finish();
rollback;
