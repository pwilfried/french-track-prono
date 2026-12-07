-- pgTAP: a member who leaves a prediction league, or whom its creator removes, keeps their row,
-- so their points and their place in the ranking (#1202). The cap counts the members present
-- only; coming back takes the same row; the creator changes the invite code.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(30);

-- Creator, three members, a newcomer, the admin of the back-office.
insert into auth.users (id, email) values
  ('de9a0000-0000-0000-0000-000000000001', 'creator-departures@example.test'),
  ('de9a0000-0000-0000-0000-000000000002', 'leaver-departures@example.test'),
  ('de9a0000-0000-0000-0000-000000000003', 'removed-departures@example.test'),
  ('de9a0000-0000-0000-0000-000000000004', 'stayer-departures@example.test'),
  ('de9a0000-0000-0000-0000-000000000005', 'newcomer-departures@example.test'),
  ('de9a0000-0000-0000-0000-000000000006', 'admin-departures@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('de9a0000-0000-0000-0000-000000000001', 'Capitaine', now(), false),
  ('de9a0000-0000-0000-0000-000000000002', 'Partante', now(), false),
  ('de9a0000-0000-0000-0000-000000000003', 'Retire', now(), false),
  ('de9a0000-0000-0000-0000-000000000004', 'Fidele', now(), false),
  ('de9a0000-0000-0000-0000-000000000005', 'Nouvelle', now(), false),
  ('de9a0000-0000-0000-0000-000000000006', 'Arbitre', now(), true);

create temp table lg (league uuid, code text);
create temp table old_code (code text);
grant all on lg, old_code to authenticated;

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;

-- A coming competition: one event already locked, one still to predict.
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('test-departures', 'Test', current_date, current_date + 5)
  returning id
)
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select id, e.slug, e.discipline, 'M', now() + e.wait, now() + e.wait
from c, (values ('test-departures-100m', '100 m', interval '1 day'),
                ('test-departures-400m', '400 m', interval '5 days')) e(slug, discipline, wait);

set local role authenticated;
select act_as('de9a0000-0000-0000-0000-000000000001');
insert into lg select * from create_league('Les Fideles', array['test-departures']);
select act_as('de9a0000-0000-0000-0000-000000000002');
select join_league((select code from lg));
select act_as('de9a0000-0000-0000-0000-000000000003');
select join_league((select code from lg));
select act_as('de9a0000-0000-0000-0000-000000000004');
select join_league((select code from lg));

-- The leaver added a prediction to the league before leaving (#1068).
reset role;
insert into league_predictions (league_id, user_id, event_id)
select (select league from lg), 'de9a0000-0000-0000-0000-000000000002', id
from events where slug = 'test-departures-100m';
set local role authenticated;

-- 1. A member leaves: their row stays, with the date they left.
select act_as('de9a0000-0000-0000-0000-000000000002');
select lives_ok($$ select leave_league((select league from lg)) $$, 'a member leaves the league');
select ok(not exists (select 1 from league_members where league_id = (select league from lg)),
  'the member gone no longer sees the league');
select act_as('de9a0000-0000-0000-0000-000000000004');
select ok((select left_at is not null and not removed from league_memberships
           where league_id = (select league from lg)
             and user_id = 'de9a0000-0000-0000-0000-000000000002'),
  'the other members still read the member gone, with the date they left: their points stay');
select is((select count(*) from league_predictions where league_id = (select league from lg)
           and user_id = 'de9a0000-0000-0000-0000-000000000002'), 1::bigint,
  'the predictions they added to the league stay: they count up to their departure');
select ok(not exists (select 1 from league_members where league_id = (select league from lg)
                      and user_id = 'de9a0000-0000-0000-0000-000000000002'),
  'the member gone is no longer among the members present');
select is((select data from league_moments where league_id = (select league from lg)
           and kind = 'member_left' and user_id = 'de9a0000-0000-0000-0000-000000000002'),
  '{"removed": false}'::jsonb, 'the feed tells the departure');
select act_as('de9a0000-0000-0000-0000-000000000002');
select is((select name from my_left_leagues() where league_id = (select league from lg)),
  'Les Fideles', 'the member gone finds the league they left, to come back');

-- 2. The creator cannot leave while someone else is in it.
select act_as('de9a0000-0000-0000-0000-000000000001');
select throws_ok($$ select leave_league((select league from lg)) $$, '2BP01', null,
  'the creator cannot leave without handing the league over');

-- 3. The creator removes a member; a member removes nobody; nobody removes the creator.
select act_as('de9a0000-0000-0000-0000-000000000004');
select throws_ok($$ select remove_league_member((select league from lg), 'de9a0000-0000-0000-0000-000000000003') $$,
  '42501', null, 'a member removes nobody');
select act_as('de9a0000-0000-0000-0000-000000000001');
select throws_ok($$ select remove_league_member((select league from lg), 'de9a0000-0000-0000-0000-000000000001') $$,
  '2BP01', null, 'the creator cannot remove themself');
select throws_ok($$ select remove_league_member((select league from lg), 'de9a0000-0000-0000-0000-000000000002') $$,
  'P0002', null, 'a member already gone cannot be removed');
select lives_ok($$ select remove_league_member((select league from lg), 'de9a0000-0000-0000-0000-000000000003') $$,
  'the creator removes a member');
select ok((select left_at is not null and removed from league_memberships
           where league_id = (select league from lg)
             and user_id = 'de9a0000-0000-0000-0000-000000000003'),
  'the member removed keeps their row, marked removed');
select is((select data from league_moments where league_id = (select league from lg)
           and kind = 'member_left' and user_id = 'de9a0000-0000-0000-0000-000000000003'),
  '{"removed": true}'::jsonb, 'the feed tells the removal');
select is((select count(*) from league_members where league_id = (select league from lg)),
  2::bigint, 'only the members present are counted');

-- 4. Coming back takes the same row; the absence is kept.
select act_as('de9a0000-0000-0000-0000-000000000003');
select throws_ok($$ select rejoin_league((select league from lg)) $$, 'P0002', null,
  'a member removed cannot come back without the code');
select ok(not exists (select 1 from my_left_leagues()),
  'a member removed is not offered to come back');
select act_as('de9a0000-0000-0000-0000-000000000002');
select is(rejoin_league((select league from lg)), (select league from lg),
  'a member who left comes back in one tap');
reset role;
select is((select count(*) from league_memberships where league_id = (select league from lg)
           and user_id = 'de9a0000-0000-0000-0000-000000000002' and left_at is null),
  1::bigint, 'coming back takes the same row');
select is((select count(*) from league_member_absences where league_id = (select league from lg)
           and user_id = 'de9a0000-0000-0000-0000-000000000002'), 1::bigint,
  'the absence is kept: the events locked meanwhile do not count');
select is((select count(*) from league_predictions where league_id = (select league from lg)
           and user_id = 'de9a0000-0000-0000-0000-000000000002'), 1::bigint,
  'the points from before stay');
set local role authenticated;

-- 5. The creator changes the code: the old one no longer lets anyone in.
insert into old_code select code from lg;
select act_as('de9a0000-0000-0000-0000-000000000004');
select throws_ok($$ select regenerate_league_code((select league from lg)) $$, '42501', null,
  'a member cannot change the code');
select act_as('de9a0000-0000-0000-0000-000000000001');
update lg set code = regenerate_league_code(league);
select isnt((select code from lg), (select code from old_code), 'the creator gets a new code');
select act_as('de9a0000-0000-0000-0000-000000000003');
select is(join_league((select code from old_code)), null, 'the old code no longer lets anyone in');
select is(join_league((select code from lg)), (select league from lg),
  'a member removed comes back with the new code');

-- 6. The cap counts the members present only.
reset role;
insert into auth.users (id, email)
select ('de9b0000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       'filler-' || n || '-departures@example.test'
from generate_series(1, 46) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('de9b0000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'Remplacant' || n, now()
from generate_series(1, 46) n;
insert into league_members (league_id, user_id)
select (select league from lg), ('de9b0000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
from generate_series(1, 46) n;
set local role authenticated;
select act_as('de9a0000-0000-0000-0000-000000000005');
select throws_ok($$ select join_league((select code from lg)) $$, '54000', null,
  'a full league (50 members present) refuses a newcomer');
select act_as('de9a0000-0000-0000-0000-000000000001');
select remove_league_member((select league from lg), 'de9b0000-0000-0000-0000-000000000001');
select act_as('de9a0000-0000-0000-0000-000000000005');
select is(join_league((select code from lg)), (select league from lg),
  'a member removed frees a place for a newcomer');

-- 7. The admin of the back-office removes the same way: the row stays.
select act_as('de9a0000-0000-0000-0000-000000000006');
select lives_ok($$ select admin_remove_league_member((select league from lg), 'de9a0000-0000-0000-0000-000000000004') $$,
  'the admin removes a member');
reset role;
select ok((select left_at is not null and removed from league_memberships
           where league_id = (select league from lg)
             and user_id = 'de9a0000-0000-0000-0000-000000000004'),
  'the member removed by the admin keeps their row');
select ok(exists (select 1 from jsonb_array_elements(private.league_member_periods((select league from lg))) m
                  where m ->> 'user_id' = 'de9a0000-0000-0000-0000-000000000004'
                    and m ->> 'left_at' is not null),
  'the trophies and the moments still rank the member gone, with their departure');

select * from finish();
rollback;
