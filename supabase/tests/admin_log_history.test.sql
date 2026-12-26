-- pgTAP: the admin log is append only, even for an admin or the database owner (#1299); the scale,
-- the Manager rules and the jokers write the values before and after; the security events have
-- their own kinds; a reversible line is undone once, by a line of its own. Rolled back at the end.
begin;
select plan(25);

insert into auth.users (id, email) values
  ('a1a10000-0000-0000-0000-000000000001', 'player@example.test'),
  ('a1a10000-0000-0000-0000-000000000002', 'admin@example.test'),
  ('a1a10000-0000-0000-0000-000000000003', 'leaver@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('a1a10000-0000-0000-0000-000000000001', 'Joueur', now(), false),
  ('a1a10000-0000-0000-0000-000000000002', 'Admin', now(), true),
  ('a1a10000-0000-0000-0000-000000000003', 'Partant', now(), true);

with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('log-history', 'Log history', current_date, current_date + 1) returning id
)
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, 'log-history-f', '100 m', 'F', now() + interval '1 day', now() + interval '23 hours'
from c;

-- The lines the undo tests use.
create temp table undo_ids (name text primary key, id uuid);
grant all on undo_ids to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a1a10000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

-- Before and after.
select admin_set_scoring_rule('wrong_place',
  (select value from scoring_rules where key = 'wrong_place') + 1);
select is(
  (select (after ->> 'wrong_place')::numeric - (before ->> 'wrong_place')::numeric from admin_actions
    where action = 'set_rule' and admin_id = 'a1a10000-0000-0000-0000-000000000002'),
  1::numeric, 'a change of the scale keeps the value before and after');
select ok(
  (select reversible from admin_actions
    where action = 'set_rule' and admin_id = 'a1a10000-0000-0000-0000-000000000002'),
  'a change of the scale is reversible');

select admin_set_manager_rules(
  (select rules || '{"budget": 123}' from manager_rules where id),
  array(select c.slug from manager_competitions mc join competitions c on c.id = mc.competition_id));
select is(
  (select array[((before -> 'rules' ->> 'budget') is distinct from '123')::text,
                after -> 'rules' ->> 'budget']
   from admin_actions
    where action = 'set_manager_rules' and admin_id = 'a1a10000-0000-0000-0000-000000000002'),
  array['true', '123'], 'a change of the Manager rules keeps the rules before and after');

select set_joker_active('predictions', 'double', false);
select is(
  (select array[before ->> 'double', after ->> 'double', payload ->> 'game'] from admin_actions
    where action = 'set_joker' and admin_id = 'a1a10000-0000-0000-0000-000000000002'),
  array['true', 'false', 'predictions'], 'turning a joker off keeps its state before and after');

-- Security events.
select admin_log_security_event('admin_sign_in');
select is(
  (select count(*)::int from admin_actions
    where action = 'admin_sign_in' and admin_id = 'a1a10000-0000-0000-0000-000000000002'),
  1, 'an admin sign-in is a line of the log');
select throws_ok($$select admin_log_security_event('set_results')$$, '22023', null,
  'only a security kind is a security event');
select throws_ok($$select admin_log_security_event('export_personal_data', '[]')$$, '22023', null,
  'the detail of a security event is an object');
select ok(
  (select bool_and(pg_get_constraintdef(oid) like '%''' || k || '''%')
   from pg_constraint, unnest(array['add_admin', 'remove_admin', 'search_email',
                                    'export_personal_data']) k
   where conname = 'admin_actions_action_check'),
  'adding or removing an admin, an e-mail search and a data export are kinds of the log');

-- Undo.
insert into undo_ids select 'rule', id from admin_actions
  where action = 'set_rule' and admin_id = 'a1a10000-0000-0000-0000-000000000002';
insert into undo_ids select 'joker', id from admin_actions
  where action = 'set_joker' and admin_id = 'a1a10000-0000-0000-0000-000000000002';
insert into undo_ids select 'manager', id from admin_actions
  where action = 'set_manager_rules' and admin_id = 'a1a10000-0000-0000-0000-000000000002';

select admin_undo_action((select id from undo_ids where name = 'rule'));
select is(
  (select value from scoring_rules where key = 'wrong_place'),
  (select (before ->> 'wrong_place')::numeric from admin_actions
    where id = (select id from undo_ids where name = 'rule')),
  'undoing a change of the scale puts the value before back');
select is(
  (select count(*)::int from admin_actions
    where undoes = (select id from undo_ids where name = 'rule') and action = 'set_rule'
      and reversible),
  1, 'the undo is a line of its own, which says what it undoes');
select throws_ok($$select admin_undo_action((select id from undo_ids where name = 'rule'))$$,
  'FT069', null, 'a line is undone once');
select throws_ok($$select admin_undo_action((select id from undo_ids where name = 'manager'))$$,
  'FT068', null, 'a line that is not reversible cannot be undone');
select throws_ok($$select admin_undo_action('a1a10000-0000-0000-0000-00000000ffff')$$,
  'P0002', null, 'an unknown line cannot be undone');

select set_joker_active('predictions', 'double', false);
select set_joker_active('predictions', 'double', true);
select set_joker_active('predictions', 'double', false);
select lives_ok($$select admin_undo_action((select id from undo_ids where name = 'joker'))$$,
  'a joker set back to the same state can be undone');
select ok((select active from jokers where game = 'predictions' and kind = 'double'),
  'undoing turning a joker off turns it on');
select set_joker_active('predictions', 'double', false);
select throws_ok(
  $$select admin_undo_action((select undoes from admin_actions where action = 'set_joker'
     and undoes is not null))$$,
  'FT069', null, 'the joker line is undone once');
select throws_ok(
  $$select admin_undo_action((select id from admin_actions where action = 'set_joker'
     and undoes = (select id from undo_ids where name = 'joker')))$$,
  'FT070', null, 'a line changed since cannot be undone');

-- Append only.
select throws_ok($$update admin_actions set reason = 'oops'$$, '42501', null,
  'an admin cannot change a line');
select throws_ok($$delete from admin_actions$$, '42501', null, 'an admin cannot erase a line');

select set_config('request.jwt.claims',
  '{"sub":"a1a10000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_action((select id from undo_ids where name = 'joker'))$$,
  '42501', null, 'a player cannot undo');

select set_config('request.jwt.claims',
  '{"sub":"a1a10000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
select admin_log_security_event('export_personal_data', '{"player": "x"}');
select set_config('request.jwt.claims',
  '{"sub":"a1a10000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select admin_set_scoring_rule('wrong_place', (select value from scoring_rules where key = 'wrong_place'));
-- An event line, written through the log writer as an RPC does.
reset role;
select set_config('request.jwt.claims',
  '{"sub":"a1a10000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select private.log_admin_action('lock_event', (select id from events where slug = 'log-history-f'),
  '{}');

-- Even the database owner, behind every security definer function.
select throws_ok($$update admin_actions set reason = 'oops'$$, 'FT067', null,
  'the owner cannot change a line');
select throws_ok($$delete from admin_actions$$, 'FT067', null, 'the owner cannot erase a line');
select throws_ok($$truncate admin_actions cascade$$, 'FT067', null,
  'the owner cannot empty the log');

-- A deleted account or event leaves the lines, without the link.
delete from auth.users where id = 'a1a10000-0000-0000-0000-000000000003';
select is(
  (select count(*)::int from admin_actions
    where action = 'export_personal_data' and admin_id is null and payload ->> 'player' = 'x'),
  1, 'a deleted admin account leaves its lines');
delete from competitions where slug = 'log-history';
select is(
  (select count(*)::int from admin_actions
    where action = 'lock_event' and event_id is null
      and admin_id = 'a1a10000-0000-0000-0000-000000000002'),
  1, 'a deleted event leaves its lines');

select * from finish();
rollback;
