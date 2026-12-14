-- pgTAP: R17, a competition created in the back-office is a draft (#1305). Neither a visitor nor a player
-- reads it, its events, start lists, entered athletes or odds, nor predicts it, even through a
-- direct API call; an admin does, and publishes it; the admin log keeps the publication. Rolled back.
begin;
select plan(26);

insert into auth.users (id, email) values
  ('d7a70000-0000-0000-0000-000000000001', 'player@example.test'),
  ('d7a70000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d7a70000-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d7a70000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd7a70000-0000-0000-0000-000000000002';

select is((select count(*)::int from competitions where is_draft), 0,
  'the competitions there before the migration are published');

-- A draft with a final, three entered athletes on its start list and its odds.
with c as (
  insert into competitions (slug, name, starts_on, ends_on, is_draft)
  values ('draft-meet', 'Draft meet', current_date + 30, current_date + 31, true) returning id
)
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, 'draft-meet-f-100m', '100 m', 'F', 'final', now() + interval '30 days',
       now() + interval '30 days' - interval '5 minutes'
from c;
insert into competition_athletes (competition_id, athlete_id)
select c.id, a.id from competitions c,
  (select id from athletes where gender = 'F' order by slug limit 3) a
where c.slug = 'draft-meet';
insert into entries (event_id, athlete_id)
select e.id, ca.athlete_id from events e
join competition_athletes ca on ca.competition_id = e.competition_id
where e.slug = 'draft-meet-f-100m';
insert into event_odds (event_id, athlete_id, odds)
select id, null, 5 from events where slug = 'draft-meet-f-100m';

-- The ids of the hidden rows and a podium of its start list, read as their owner.
create temp table hidden as
select e.id as event_id, e.competition_id,
       (select array_agg(athlete_id order by athlete_id) from entries where event_id = e.id) as podium
from events e where e.slug = 'draft-meet-f-100m';
grant select on hidden to anon, authenticated;

-- A visitor.
set local role anon;
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from competitions where slug = 'draft-meet'), 0,
  'a visitor does not see a draft competition');
select is((select count(*)::int from events where slug = 'draft-meet-f-100m'), 0,
  'a visitor does not see its events');
select is((select count(*)::int from entries where event_id = (select event_id from hidden)), 0,
  'a visitor does not see its start list');
select is((select count(*)::int from event_odds where event_id = (select event_id from hidden)), 0,
  'a visitor does not see its odds');
select is((select count(*)::int from competition_athletes
  where competition_id = (select competition_id from hidden)), 0,
  'a visitor does not see its entered athletes');
select is((select count(*)::int from competitions where slug = 'ultimate-championship-2026'), 1,
  'a visitor still sees a published competition');
reset role;

-- A player.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d7a70000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from competitions where slug = 'draft-meet'), 0,
  'a player does not see a draft competition');
select is((select count(*)::int from events where slug = 'draft-meet-f-100m'), 0,
  'a player does not see its events');
select is((select count(*)::int from entries where event_id = (select event_id from hidden)), 0,
  'a player does not see its start list');
select is((select count(*)::int from event_odds where event_id = (select event_id from hidden)), 0,
  'a player does not see its odds');
select is((select count(*)::int from competition_athletes
  where competition_id = (select competition_id from hidden)), 0,
  'a player does not see its entered athletes');
select ok(not is_predictable((select event_id from hidden)), 'a draft final is not open to predictions');
select throws_ok(
  $$insert into predictions (user_id, event_id, p1, p2, p3)
    select 'd7a70000-0000-0000-0000-000000000001', event_id, podium[1], podium[2], podium[3]
    from hidden$$,
  'FT001', null, 'a player cannot predict a draft, even through a direct API call');
select throws_ok($$select admin_publish_competition('draft-meet')$$, '42501', null,
  'a player cannot publish a competition');

-- The admin.
select set_config('request.jwt.claims',
  '{"sub":"d7a70000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from competitions where slug = 'draft-meet'), 1,
  'an admin sees a draft competition');
select is((select count(*)::int from events where slug = 'draft-meet-f-100m'), 1,
  'an admin sees its events');
select is((select count(*)::int from event_odds where event_id = (select event_id from hidden)), 1,
  'an admin sees its odds');
select is(admin_create_competition('draft-new', 'Draft new', 'france', '', '', current_date + 40,
  current_date + 41), 'draft-new', 'an admin creates a competition');
select ok((select is_draft from competitions where slug = 'draft-new'),
  'a competition created in the back-office is a draft');
select throws_ok($$select admin_publish_competition('nope')$$, 'FT004', null,
  'only a known competition is published');
select lives_ok($$select admin_publish_competition('draft-meet')$$, 'an admin publishes a draft');
select lives_ok($$select admin_publish_competition('draft-meet')$$,
  'publishing a published competition does nothing');
reset role;
select is((select count(*)::int from admin_actions
  where action = 'publish_competition' and admin_id = 'd7a70000-0000-0000-0000-000000000002'
    and payload ->> 'competition' = 'draft-meet'), 1,
  'the admin log keeps the publication, once');

-- Published: the player sees it, and the final opens.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d7a70000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from entries where event_id = (select event_id from hidden)), 3,
  'a player sees the start list of a published competition');
select ok(is_predictable((select event_id from hidden)), 'its final opens to predictions');
reset role;

select * from finish();
rollback;
