-- pgTAP: R17 continued (#1644, after #1305 and #1637). An admin who prepares a draft further (its
-- result, its performances, the FrenchTrack podium, the manager game) still hides it: neither a
-- visitor nor a player reads its results, performances or the records drawn from them, nor finds it
-- among the FrenchTrack challenges or the manager competitions. An admin reads it all. Once
-- published, it reads as before, and its records follow its results. Rolled back.
begin;
select plan(20);

insert into auth.users (id, email) values
  ('d7a71644-0000-0000-0000-000000000001', 'player@example.test'),
  ('d7a71644-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d7a71644-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d7a71644-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd7a71644-0000-0000-0000-000000000002';

-- A draft final with three athletes, its result, their performances, a FrenchTrack podium, and the
-- draft eligible to the manager game. The winning mark beats every record, so a record from it
-- would show.
with c as (
  insert into competitions (slug, name, starts_on, ends_on, is_draft)
  values ('draft-1644', 'Draft 1644 meet', current_date + 30, current_date + 31, true) returning id
)
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, 'draft-1644-f-100m', '100 m', 'F', 'final', now() + interval '30 days',
       now() + interval '30 days' - interval '5 minutes'
from c;
insert into entries (event_id, athlete_id)
select e.id, a.id from events e,
  (select id from athletes where gender = 'F' order by slug limit 3) a
where e.slug = 'draft-1644-f-100m';

create temp table hidden as
select e.id as event_id, e.competition_id,
       season_of((e.starts_at at time zone 'Europe/Paris')::date) as season,
       (select array_agg(athlete_id order by athlete_id) from entries where event_id = e.id) as podium
from events e where e.slug = 'draft-1644-f-100m';
grant select on hidden to anon, authenticated;

insert into results (event_id, athlete_id, rank, mark)
select event_id, podium[1], 1, '9.01' from hidden
union all select event_id, podium[2], 2, '9.02' from hidden
union all select event_id, podium[3], 3, '9.03' from hidden;
insert into event_performances (event_id, athlete_id, place, mark)
select event_id, podium[1], 1, '9.01' from hidden;
insert into frenchtrack_picks (event_id, p1, p2, p3)
select event_id, podium[1], podium[2], podium[3] from hidden;
insert into manager_competitions (competition_id) select competition_id from hidden;

-- A visitor.
set local role anon;
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from results where event_id = (select event_id from hidden)), 0,
  'a visitor does not read the result of a draft');
select is((select count(*)::int from event_performances
  where event_id = (select event_id from hidden)), 0,
  'a visitor does not read the performances of a draft');
select is((select count(*)::int from athlete_records where meeting_name = 'Draft 1644 meet'), 0,
  'a visitor does not read a record drawn from a draft');
select ok((select count(*) from results) > 0, 'a visitor still reads the published results');
reset role;

-- A player.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d7a71644-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from results where event_id = (select event_id from hidden)), 0,
  'a player does not read the result of a draft');
select is((select count(*)::int from event_performances
  where event_id = (select event_id from hidden)), 0,
  'a player does not read the performances of a draft');
select is((select count(*)::int from athlete_records where meeting_name = 'Draft 1644 meet'), 0,
  'a player does not read a record drawn from a draft');
select is((select count(*)::int from frenchtrack_challenges((select season from hidden))
  where event_id = (select event_id from hidden)), 0,
  'a FrenchTrack podium on a draft is not a challenge for a player');
select is((select count(*)::int from manager_competitions
  where competition_id = (select competition_id from hidden)), 0,
  'a player does not see a draft among the manager competitions');
select ok((select count(*) from results) > 0, 'a player still reads the published results');

-- The admin.
select set_config('request.jwt.claims',
  '{"sub":"d7a71644-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from results where event_id = (select event_id from hidden)), 3,
  'an admin reads the result of a draft');
select is((select count(*)::int from event_performances
  where event_id = (select event_id from hidden)), 1,
  'an admin reads the performances of a draft');
select is((select count(*)::int from manager_competitions
  where competition_id = (select competition_id from hidden)), 1,
  'an admin sees a draft among the manager competitions');
select lives_ok($$select admin_publish_competition('draft-1644')$$, 'an admin publishes the draft');

-- Published: it reads as before.
select set_config('request.jwt.claims',
  '{"sub":"d7a71644-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from results where event_id = (select event_id from hidden)), 3,
  'a player reads the result of a published competition');
select is((select count(*)::int from event_performances
  where event_id = (select event_id from hidden)), 1,
  'a player reads its performances');
select is((select count(*)::int from athlete_records
  where meeting_name = 'Draft 1644 meet' and athlete_id = (select podium[1] from hidden)), 2,
  'its result gives its records once published (personal and season best)');
select is((select count(*)::int from frenchtrack_challenges((select season from hidden))
  where event_id = (select event_id from hidden)), 1,
  'its FrenchTrack podium is a challenge');
select is((select count(*)::int from manager_competitions
  where competition_id = (select competition_id from hidden)), 1,
  'it is among the manager competitions');
reset role;

set local role anon;
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from results where event_id = (select event_id from hidden)), 3,
  'a visitor reads the result of a published competition');
reset role;

select * from finish();
