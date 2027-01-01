-- pgTAP: a draft competition stays unknown to the functions a player calls with its slug or id
-- (#1637, after #1305): creating a league, adding a competition to a league, turning on a programme
-- alert, listing the competitions of a manager league, the seasons of the athletes (#2362). A published one behaves as before. Rolled back.
begin;
select plan(13);

insert into auth.users (id, email) values
  ('d7a71637-0000-0000-0000-000000000001', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d7a71637-0000-0000-0000-000000000001', 'Joueur', now());

insert into competitions (slug, name, starts_on, ends_on, is_draft) values
  ('draft-1637', 'Draft meet', current_date + 30, current_date + 31, true),
  ('published-1637', 'Published meet', current_date + 30, current_date + 31, false);
-- An admin made both eligible to the manager game: the draft still does not show.
insert into manager_competitions (competition_id)
select id from competitions where slug in ('draft-1637', 'published-1637');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d7a71637-0000-0000-0000-000000000001","role":"authenticated"}', true);

select throws_ok($$select create_league('Ligue', array['draft-1637'])$$, 'P0002', null,
  'a player cannot create a league on a draft competition');
select throws_ok($$select create_league('Ligue', array['published-1637', 'draft-1637'])$$, 'P0002',
  null, 'nor slip a draft among published competitions');
select lives_ok($$select create_league('Ma ligue', array['published-1637'])$$,
  'a player still creates a league on a published competition');

create temp table my_league on commit drop as
select id from leagues where owner_id = 'd7a71637-0000-0000-0000-000000000001';

select throws_ok(
  $$select add_league_competition((select id from my_league), 'draft-1637')$$, 'P0002', null,
  'a player cannot add a draft competition to their league');
select throws_ok(
  $$select add_league_competition((select id from my_league), 'nope-1637')$$, 'P0002', null,
  'an unknown competition gets the same answer');
select is((select count(*)::int from league_competitions where league_id = (select id from my_league)),
  1, 'the league keeps its published competition only');

select throws_ok($$select turn_on_program_alert('draft-1637')$$, 'P0002', null,
  'a player cannot turn on an alert on a draft competition');
select throws_ok($$select turn_on_program_alert('nope-1637')$$, 'P0002', null,
  'an unknown competition gets the same answer');
select lives_ok($$select turn_on_program_alert('published-1637')$$,
  'a player still turns on an alert on a published competition');
select is((select count(*)::int from program_alerts
  where user_id = 'd7a71637-0000-0000-0000-000000000001'), 1,
  'only the alert on the published competition is kept');

select is(
  (select array_agg(name order by name) from list_manager_available_competitions()
   where name in ('Draft meet', 'Published meet')),
  array['Published meet'],
  'a draft eligible to the manager game is not offered to a player');
reset role;

-- The participation of an athlete counts the competitions of the season: a draft would give itself
-- away there, to a visitor too. Both competitions have the athlete's event, with the athlete entered.
insert into athletes (id, slug, name, country_code, gender, manager_price)
values ('d7a71637-0000-0000-0000-0000000000a1', 'draft-athlete', 'Brouillonne Fictive', 'FRA', 'F', 10);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
values ('d7a71637-0000-0000-0000-0000000000a1', '1500 m', true);
update competitions set race_level = 'championship',
  starts_on = (now() at time zone 'Europe/Paris')::date, ends_on = (now() at time zone 'Europe/Paris')::date
where slug in ('draft-1637', 'published-1637');
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select id, slug || '-1500', '1500 m', 'F', now() - interval '1 hour', now() - interval '1 hour'
from competitions where slug in ('draft-1637', 'published-1637');
insert into entries (event_id, athlete_id)
select id, 'd7a71637-0000-0000-0000-0000000000a1' from events
where slug in ('draft-1637-1500', 'published-1637-1500');
create function pg_temp.season() returns text language sql as $$
  select races || '/' || scheduled from athlete_participation('d7a71637-0000-0000-0000-0000000000a1')
  where race_level = 'championship' order by season desc limit 1
$$;
grant execute on function pg_temp.season() to anon;
set local role anon;
select set_config('ftp.with_draft', pg_temp.season(), true);
reset role;
update competitions set is_draft = false where slug = 'draft-1637';
select set_config('ftp.published', pg_temp.season(), true);
select is(split_part(current_setting('ftp.published'), '/', 1)::int
          - split_part(current_setting('ftp.with_draft'), '/', 1)::int, 1,
  'a visitor does not see the race of a draft competition in the participation of an athlete');
select is(split_part(current_setting('ftp.published'), '/', 2)::int
          - split_part(current_setting('ftp.with_draft'), '/', 2)::int, 1,
  'nor the draft among the competitions of the season');

select * from finish();
rollback;
