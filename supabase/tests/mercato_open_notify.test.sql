-- pgTAP: « mercato_open » (#1437): one notification per member when the mercato opens, none for
-- a non-member, none twice. Rolled back at the end.
begin;
select plan(5);

insert into auth.users (id, email)
select ('ac870000-0000-0000-0000-00000000000' || n)::uuid, 'open-' || n || '@example.test'
from generate_series(1, 3) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('ac870000-0000-0000-0000-00000000000' || n)::uuid,
  (array['Ouverture Une', 'Ouverture Deux', 'Ouverture Trois'])[n], now()
from generate_series(1, 3) n;
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
select 'https://push.example.test/open-' || n, ('ac870000-0000-0000-0000-00000000000' || n)::uuid,
  'key', 'auth'
from generate_series(1, 3) n;
insert into reminder_settings (user_id, quiet_from, quiet_to)
select ('ac870000-0000-0000-0000-00000000000' || n)::uuid, 0, 0 from generate_series(1, 3) n;

-- Players 1 and 2 are members; player 3 is not. The mercato opened 1 hour ago.
insert into manager_leagues (id, name, owner_id, rules, mercato_opened_at) values
  ('c1437100-0000-0000-0000-0000000000f1', 'Ouvertures', 'ac870000-0000-0000-0000-000000000001',
   '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 1, "nextHours": 24}}',
   now() - interval '1 hour');
insert into manager_members (league_id, user_id)
select 'c1437100-0000-0000-0000-0000000000f1', ('ac870000-0000-0000-0000-00000000000' || n)::uuid
from generate_series(1, 2) n;

create temp view due as
  select d.user_id, d.kind, d.ref, d.payload from private.reminder_due() d
  where d.user_id::text like 'ac870000-%' and d.kind = 'mercato_open';

select is((select count(*)::int from due), 2, 'one notification per member');
select is((select count(*)::int from due where user_id = 'ac870000-0000-0000-0000-000000000003'),
  0, 'none for a non-member');
select is((select ref from due limit 1), 'c1437100-0000-0000-0000-0000000000f1',
  'tagged by league');
select is((select payload ->> 'league_name' from due limit 1), 'Ouvertures', 'carries the league name');

insert into reminder_log (user_id, kind, evening, ref)
values ('ac870000-0000-0000-0000-000000000001', 'mercato_open', current_date,
        'c1437100-0000-0000-0000-0000000000f1');
select is((select count(*)::int from due), 1, 'not sent twice to the same member');

select * from finish();
rollback;
