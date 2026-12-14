-- pgTAP: break check of v0.46 (#1497). The attacks of a visitor, a player or a stolen admin
-- password on what the milestone added (draft competitions, settings of a locked event), through
-- direct API calls. Each one is repelled. Rolled back.
begin;
select plan(13);

insert into auth.users (id, email) values
  ('b0460000-0000-0000-0000-000000000001', 'player@example.test'),
  ('b0460000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('b0460000-0000-0000-0000-000000000001', 'Joueur046', now()),
  ('b0460000-0000-0000-0000-000000000002', 'Admin046', now());
update profiles set is_admin = true where id = 'b0460000-0000-0000-0000-000000000002';

-- A draft with an open final, and a published competition whose final locked an hour ago.
with c as (
  insert into competitions (slug, name, starts_on, ends_on, is_draft)
  values ('bc046-draft', 'Draft 046', current_date + 30, current_date + 31, true) returning id
)
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, 'bc046-draft-f-100m', '100 m', 'F', 'final', now() + interval '30 days',
       now() + interval '30 days' - interval '5 minutes'
from c;
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('bc046-pub', 'Published 046', current_date, current_date + 1) returning id
)
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, 'bc046-pub-f-100m', '100 m', 'F', 'final', now() - interval '30 minutes',
       now() - interval '1 hour'
from c;

create temp table ids as
select (select id from competitions where slug = 'bc046-draft') as draft,
       (select id from events where slug = 'bc046-pub-f-100m') as locked;
grant select on ids to anon, authenticated;

-- A visitor.
set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok($$select admin_publish_competition('bc046-draft')$$, '42501', null,
  'a visitor cannot publish a draft');
reset role;

-- A player, calling the API directly.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b0460000-0000-0000-0000-000000000001","role":"authenticated"}', true);
update competitions set is_draft = false where slug = 'bc046-draft';
update events set lock_at = now() + interval '1 day' where slug = 'bc046-pub-f-100m';
select throws_ok(
  $$insert into competitions (slug, name, starts_on, ends_on)
    values ('bc046-mine', 'Mine', current_date, current_date)$$,
  '42501', null, 'a player cannot create a competition through the table');
select throws_ok(
  $$insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
    select draft, 'bc046-draft-m-100m', '100 m', 'M', 'final', now() + interval '30 days',
           now() + interval '30 days' - interval '5 minutes' from ids$$,
  '42501', null, 'a player cannot add an event to a draft');
select throws_ok(
  $$select admin_create_competition('bc046-x', 'X', 'france', '', '', current_date, current_date)$$,
  '42501', null, 'a player cannot create a competition through the function');
select throws_ok(
  $$select admin_update_event('bc046-pub-f-100m', 'final', now() - interval '30 minutes',
                              now() + interval '1 day', true, 'reopen it for me')$$,
  '42501', null, 'a player cannot reopen a locked event, even with a reason');
reset role;

select is((select is_draft from competitions where slug = 'bc046-draft'), true,
  'a direct update of a player does not publish the draft');
select ok((select lock_at <= now() from events where slug = 'bc046-pub-f-100m'),
  'a direct update of a player does not reopen a locked event');

-- An admin whose password was stolen, without the second factor (aal1).
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b0460000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int from competitions where slug = 'bc046-draft'), 0,
  'an admin without the second factor does not see a draft');
select throws_ok($$select admin_publish_competition('bc046-draft')$$, '42501', null,
  'an admin without the second factor cannot publish a draft');
reset role;

-- The admin with the second factor: a locked event changes only through admin_update_event.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b0460000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
update events set lock_at = now() + interval '1 day', starts_at = now() + interval '1 day'
where slug = 'bc046-pub-f-100m';
update competitions set is_draft = false where slug = 'bc046-draft';
select throws_ok(
  $$select admin_update_event('bc046-pub-f-100m', 'final', now() + interval '1 day',
                              now() + interval '1 day', true, '   ')$$,
  'FT074', null, 'a reason made of spaces does not reopen a locked event');
reset role;

select ok((select lock_at <= now() from events where slug = 'bc046-pub-f-100m'),
  'a direct update of an admin does not reopen a locked event either');
select is((select is_draft from competitions where slug = 'bc046-draft'), true,
  'a draft is published only through admin_publish_competition, which logs it');
select is((select count(*)::int from admin_actions where action = 'publish_competition'
           and payload ->> 'competition' = 'bc046-draft'), 0,
  'no publication was logged for the draft');

select * from finish();
rollback;
