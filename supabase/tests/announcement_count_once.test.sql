-- pgTAP (#2115): a player counts at most one view and one click per announcement, and nobody
-- reads who counted.
begin;
select plan(7);

insert into auth.users (id, email) values
  ('f2115000-0000-0000-0000-000000000001', 'player1@example.test'),
  ('f2115000-0000-0000-0000-000000000002', 'player2@example.test'),
  ('f2115000-0000-0000-0000-000000000003', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('f2115000-0000-0000-0000-000000000001', 'Joueur2115a', now()),
  ('f2115000-0000-0000-0000-000000000002', 'Joueur2115b', now()),
  ('f2115000-0000-0000-0000-000000000003', 'Admin2115', now());
update profiles set is_admin = true where id = 'f2115000-0000-0000-0000-000000000003';

create temp table ctx (online uuid);
grant all on ctx to authenticated;
insert into ctx default values;

select set_config('request.jwt.claims',
  '{"sub":"f2115000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
update ctx set online = admin_publish_announcement('schedule', 'Une fois', null, '/communaute');

-- One player calls each function 10 times.
select set_config('request.jwt.claims',
  '{"sub":"f2115000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select record_announcement_view((select online from ctx)) from generate_series(1, 10);
select record_announcement_click((select online from ctx)) from generate_series(1, 10);
reset role;
select is((select views from announcements where id = (select online from ctx)), 1,
  'ten views by the same player count once');
select is((select clicks from announcements where id = (select online from ctx)), 1,
  'ten clicks by the same player count once');

-- Another player counts too.
select set_config('request.jwt.claims',
  '{"sub":"f2115000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select record_announcement_view((select online from ctx));
reset role;
select is((select views from announcements where id = (select online from ctx)), 2,
  'a view by another player counts');

-- Nobody reads who counted, the admin included.
select ok(not has_table_privilege('authenticated', 'announcement_counted', 'select')
          and not has_table_privilege('anon', 'announcement_counted', 'select'),
  'nobody reads who saw an announcement through the API');
select set_config('request.jwt.claims',
  '{"sub":"f2115000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
set local role authenticated;
select throws_ok($$ select * from announcement_counted $$, '42501', null,
  'the admin cannot read who saw an announcement');
select throws_ok($$ insert into announcement_counted values
  ((select online from ctx), 'f2115000-0000-0000-0000-000000000003', 'view') $$, '42501', null,
  'a player cannot write the table directly');
reset role;

-- The rows leave with the account.
delete from auth.users where id = 'f2115000-0000-0000-0000-000000000001';
select is((select count(*)::int from announcement_counted
           where user_id = 'f2115000-0000-0000-0000-000000000001'), 0,
  'the rows of a deleted account go away');

select * from finish();
rollback;
