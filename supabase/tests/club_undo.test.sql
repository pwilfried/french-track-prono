-- pgTAP: the admin undoes a club merge or validation, and lists the merges of a club (#2054).
begin;
select plan(16);

insert into auth.users (id, email) values
  ('cdcdcdcd-0000-0000-0000-000000000001', 'admin-undo@example.test'),
  ('cdcdcdcd-0000-0000-0000-000000000002', 'undo-player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('cdcdcdcd-0000-0000-0000-000000000001', 'Admin Annule', now(), true),
  ('cdcdcdcd-0000-0000-0000-000000000002', 'Gazelle Zundo', now(), false);
insert into clubs (id, name, city, department, source, validated, created_by) values
  ('cdcdcdcd-1111-0000-0000-000000000001', 'AC Zundo', 'Zundo', '92', 'player', false,
   'cdcdcdcd-0000-0000-0000-000000000002'),
  ('cdcdcdcd-1111-0000-0000-000000000002', 'Athletic Club de Zundo', 'Zundo', '92', 'import', true, null),
  ('cdcdcdcd-1111-0000-0000-000000000003', 'Zundo Foulées', 'Zundo', '92', 'player', false, null);
update profiles set club_id = 'cdcdcdcd-1111-0000-0000-000000000001'
  where id = 'cdcdcdcd-0000-0000-0000-000000000002';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cdcdcdcd-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_club_change('cdcdcdcd-1111-0000-0000-000000000001')$$,
  '42501', null, 'a player cannot undo a club change');
select throws_ok($$select * from admin_club_merges('cdcdcdcd-1111-0000-0000-000000000002')$$,
  '42501', null, 'a player cannot list the merges');

select set_config('request.jwt.claims',
  '{"sub":"cdcdcdcd-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select admin_merge_club('cdcdcdcd-1111-0000-0000-000000000001', 'cdcdcdcd-1111-0000-0000-000000000002');
select results_eq(
  $$select name, players from admin_club_merges('cdcdcdcd-1111-0000-0000-000000000002')$$,
  $$values ('AC Zundo', 1)$$, 'the merge is listed in the club kept');

select admin_undo_club_change('cdcdcdcd-1111-0000-0000-000000000001');
-- Read the tables as the owner: row security hides a club to validate from the admin's own role.
reset role;
select is((select count(*)::int from clubs where id = 'cdcdcdcd-1111-0000-0000-000000000001'), 1,
  'the undo brings the club back with its id');
select is((select club_id from profiles where id = 'cdcdcdcd-0000-0000-0000-000000000002'),
  'cdcdcdcd-1111-0000-0000-000000000001'::uuid, 'its player is back on it');
select is((select validated from clubs where id = 'cdcdcdcd-1111-0000-0000-000000000001'), false,
  'the club is as it was: still to validate');
select is((select count(*)::int from club_notices
  where profile_id = 'cdcdcdcd-0000-0000-0000-000000000002'), 0,
  'the unread « merged » notice is withdrawn');
select is((select count(*)::int from admin_club_merges('cdcdcdcd-1111-0000-0000-000000000002')), 0,
  'an undone merge is no longer listed');
select is((select count(*)::int from admin_actions where action = 'moderate_club'
  and payload->>'action' = 'undo_merge'), 1, 'the undo is a line of the log');
select throws_ok($$select admin_undo_club_change('cdcdcdcd-1111-0000-0000-000000000001')$$,
  'P0002', null, 'nothing is left to undo');

-- A validation is undone too.
select admin_validate_club('cdcdcdcd-1111-0000-0000-000000000003');
select admin_undo_club_change('cdcdcdcd-1111-0000-0000-000000000003');
select is((select validated from clubs where id = 'cdcdcdcd-1111-0000-0000-000000000003'), false,
  'the validation is undone');

-- A merge cannot be undone once the player has left the club kept: the others stay.
select admin_merge_club('cdcdcdcd-1111-0000-0000-000000000001', 'cdcdcdcd-1111-0000-0000-000000000002');
reset role;
update profiles set club_id = null where id = 'cdcdcdcd-0000-0000-0000-000000000002';
select set_config('request.jwt.claims',
  '{"sub":"cdcdcdcd-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select admin_undo_club_change('cdcdcdcd-1111-0000-0000-000000000001');
select is((select club_id from profiles where id = 'cdcdcdcd-0000-0000-0000-000000000002'), null,
  'a player who left the club kept is not dragged back');

-- #2184: the club merged had a SIREN, taken since by another club (the official list loaded again).
reset role;
update profiles set club_id = 'cdcdcdcd-1111-0000-0000-000000000001'
  where id = 'cdcdcdcd-0000-0000-0000-000000000002';
update clubs set siren = '900000184' where id = 'cdcdcdcd-1111-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cdcdcdcd-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select admin_merge_club('cdcdcdcd-1111-0000-0000-000000000001', 'cdcdcdcd-1111-0000-0000-000000000002');
reset role;
insert into clubs (id, name, city, department, siren, source, validated) values
  ('cdcdcdcd-1111-0000-0000-000000000004', 'AC Zundo Officiel', 'Zundo', '92', '900000184',
   'import', true);
set local role authenticated;
select throws_ok($$select admin_undo_club_change('cdcdcdcd-1111-0000-0000-000000000001')$$,
  'FT070', null, 'a merge whose SIREN is taken since is changed since, not already undone');
reset role;
select is((select count(*)::int from clubs where id = 'cdcdcdcd-1111-0000-0000-000000000001'), 0,
  'the refused undo does not bring the club back');
select is((select club_id from profiles where id = 'cdcdcdcd-0000-0000-0000-000000000002'),
  'cdcdcdcd-1111-0000-0000-000000000002'::uuid, 'the refused undo moves no player');
select is((select count(*)::int from admin_club_merges('cdcdcdcd-1111-0000-0000-000000000002')), 1,
  'the refused merge is still listed, not marked undone');

select * from finish();
rollback;
