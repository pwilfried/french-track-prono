-- pgTAP: a prediction league can be joined as long as one of its events is still to predict
-- (#1202, replaces #780); the newcomer only counts the events locked after their arrival (#376).
-- The official league stays open to everyone.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(18);

insert into auth.users (id, email) values
  ('57a70000-0000-0000-0000-000000000001', 'creator-started@example.test'),
  ('57a70000-0000-0000-0000-000000000002', 'early-started@example.test'),
  ('57a70000-0000-0000-0000-000000000003', 'late-started@example.test'),
  ('57a70000-0000-0000-0000-000000000004', 'last-started@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('57a70000-0000-0000-0000-000000000001', 'Fondatrice', now()),
  ('57a70000-0000-0000-0000-000000000002', 'Matinale', now()),
  ('57a70000-0000-0000-0000-000000000003', 'Tardive', now()),
  ('57a70000-0000-0000-0000-000000000004', 'Derniere', now());

create temp table pub (league uuid, code text);
create temp table priv (league uuid, code text);
grant all on pub, priv to authenticated;

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;

-- A coming competition with two events, locked in ten and eleven days.
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('test-league-started', 'Test', current_date + 10, current_date + 11)
  returning id
)
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select id, e.slug, e.discipline, 'F', now() + e.wait, now() + e.wait
from c, (values ('test-league-started-100m', '100 m', interval '10 days'),
                ('test-league-started-200m', '200 m', interval '11 days')) e(slug, discipline, wait);

-- The official league, on the same competition (the migration may have made one: set it aside).
delete from leagues where is_official;
with l as (
  insert into leagues (name, owner_id, is_public, is_official)
  values ('Ligue FrenchTrack', '57a70000-0000-0000-0000-000000000001', true, true)
  returning id
), m as (
  insert into league_members (league_id, user_id, role)
  select id, '57a70000-0000-0000-0000-000000000001', 'owner' from l
)
insert into league_competitions (league_id, competition_id)
select l.id, c.id from l, competitions c where c.slug = 'test-league-started';

set local role authenticated;
select act_as('57a70000-0000-0000-0000-000000000001');
insert into pub select * from create_league('Les Matinaux', array['test-league-started'], true);
insert into priv select * from create_league('Entre amis', array['test-league-started']);

-- Before the first lock, anyone may come in.
select act_as('57a70000-0000-0000-0000-000000000002');
select is(league_invite_status((select code from priv)), 'open',
  'before the first lock, the invite page offers to join');
select is(join_league((select code from priv)), (select league from priv),
  'before the first lock, a player joins with the code');
select is(join_public_league((select league from pub)), (select league from pub),
  'before the first lock, a player joins a public league in one tap');
select is((select locked_events from list_public_leagues() where league_id = (select league from pub)),
  0::bigint, 'a public league not started has no event played');

-- The first event is locked: the leagues have started, the second event is still to predict.
reset role;
update events set lock_at = now() - interval '1 minute', starts_at = now() - interval '1 minute'
where slug = 'test-league-started-100m';
set local role authenticated;

select act_as('57a70000-0000-0000-0000-000000000003');
select is(league_invite_status((select code from priv)), 'open',
  'the invite page of a started league with an event to predict offers to join');
select is(join_league((select code from priv)), (select league from priv),
  'a newcomer joins a started league with the code while an event is to predict');
select is(join_public_league((select league from pub)), (select league from pub),
  'a newcomer joins a started public league while an event is to predict');
select ok((select joined_at from league_members
           where league_id = (select league from priv)
             and user_id = '57a70000-0000-0000-0000-000000000003')
          > (select lock_at from events where slug = 'test-league-started-100m'),
  'the newcomer arrives after the locked event: its points do not count for them');
select act_as('57a70000-0000-0000-0000-000000000004');
select is((select locked_events from list_public_leagues() where league_id = (select league from pub)),
  1::bigint, 'a started public league stays in « Découvrir » with its events played');

-- Every event is locked: nothing left to predict, nobody new comes in.
reset role;
update events set lock_at = now() - interval '1 minute', starts_at = now() - interval '1 minute'
where slug = 'test-league-started-200m';
set local role authenticated;

select act_as('57a70000-0000-0000-0000-000000000004');
select throws_ok($$ select join_league((select code from priv)) $$, 'FT032', null,
  'with nothing left to predict, a newcomer cannot join with the code');
select throws_ok($$ select join_public_league((select league from pub)) $$, 'FT032', null,
  'with nothing left to predict, a newcomer cannot join a public league');
select is(league_invite_status((select code from priv)), 'nothing_left',
  'the invite page of a league with nothing left to predict says so');
select ok(not exists (select 1 from list_public_leagues() where league_id = (select league from pub)),
  'a public league with nothing left to predict leaves « Découvrir »');
select is(league_invite_status('ZZZZZZ'), null, 'an unknown code has no status');

-- A league without any competition yet stays open: its creator adds one.
reset role;
create temp table bare as
  with l as (insert into leagues (name, owner_id)
             values ('Sans compétition', '57a70000-0000-0000-0000-000000000001')
             returning invite_code)
  select invite_code as code from l;
grant all on bare to authenticated;
set local role authenticated;
select is(league_invite_status((select code from bare)), 'open',
  'a league without any competition yet stays open');

-- A member who joins again is simply taken to the league.
select act_as('57a70000-0000-0000-0000-000000000002');
select is(join_league((select code from priv)), (select league from priv),
  'a member who joins the league again is taken to it');

-- The official league stays open: everyone is in it.
select act_as('57a70000-0000-0000-0000-000000000004');
select ok(exists (select 1 from list_public_leagues() where is_official),
  'the official league stays in the list once its competition is over');
select lives_ok($$ select join_public_league((select league_id from list_public_leagues() where is_official)) $$,
  'a newcomer still joins the official league once its events are all locked');

select * from finish();
rollback;
