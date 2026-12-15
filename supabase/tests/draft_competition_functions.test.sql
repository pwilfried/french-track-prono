-- pgTAP: a draft competition stays unknown to the functions a player calls with its slug or id
-- (#1637, after #1305): creating a league, adding a competition to a league, turning on a programme
-- alert, listing the competitions of a manager league. A published one behaves as before. Rolled back.
begin;
select plan(11);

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

select * from finish();
rollback;
