-- pgTAP: break-check of v0.51 (#1777). « À faire » counts the finals of the competitions of the
-- player's leagues (#1738), read on the player's session through league_members → leagues →
-- league_competitions → competitions. This replays that read as an attacker would, straight on
-- the database: another player's id, a player outside the league, a player who left, no session.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(7);

insert into auth.users (id, email) values
  ('1777aaaa-0000-0000-0000-000000000001', 'owner-todo@example.test'),
  ('1777aaaa-0000-0000-0000-000000000002', 'outsider-todo@example.test'),
  ('1777aaaa-0000-0000-0000-000000000003', 'leaver-todo@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('1777aaaa-0000-0000-0000-000000000001', 'Chef', now()),
  ('1777aaaa-0000-0000-0000-000000000002', 'Curieux', now()),
  ('1777aaaa-0000-0000-0000-000000000003', 'Partant', now());

-- A private league on a coming competition, with a final still to predict.
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('test-todo-private', 'Test', current_date + 1, current_date + 3)
  returning id
)
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select id, 'test-todo-private-100m', '100 m', 'M', 'final', now() + interval '2 days',
       now() + interval '2 days'
from c;

create temp table lg (league uuid, code text);
grant all on lg to authenticated;

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;

-- The read of the « Mes pronos » reader (leagueCompetitionSlugs), for any player id.
create function slugs_of(p_user uuid) returns text[] language sql as $$
  select coalesce(array_agg(c.slug order by c.slug), '{}')
  from league_members m
  join leagues l on l.id = m.league_id
  join league_competitions lc on lc.league_id = l.id
  join competitions c on c.id = lc.competition_id
  where m.user_id = p_user
$$;
-- Without a session the read is either refused or empty: both reveal nothing.
create function slugs_or_refused(p_user uuid) returns text[] language plpgsql as $$
begin
  return slugs_of(p_user);
exception when insufficient_privilege then
  return '{}';
end $$;
grant execute on function slugs_of(uuid), slugs_or_refused(uuid) to authenticated, anon;

set local role authenticated;
select act_as('1777aaaa-0000-0000-0000-000000000001');
insert into lg select * from create_league('Ligue privée', array['test-todo-private'], false);
select act_as('1777aaaa-0000-0000-0000-000000000003');
select join_league((select code from lg));

select act_as('1777aaaa-0000-0000-0000-000000000001');
select is(slugs_of('1777aaaa-0000-0000-0000-000000000001'), array['test-todo-private'],
  'a member reads the competitions of their own league');

-- An outsider asks with the owner's id: row level security hides the league.
select act_as('1777aaaa-0000-0000-0000-000000000002');
select is(slugs_of('1777aaaa-0000-0000-0000-000000000001'), '{}'::text[],
  'an outsider does not read the competitions of another player''s private league');
select is((select count(*) from league_competitions where league_id = (select league from lg)),
  0::bigint, 'an outsider reads no competition of a private league directly');
select is((select count(*) from league_members where league_id = (select league from lg)),
  0::bigint, 'an outsider reads no membership of a private league');
select is(slugs_of('1777aaaa-0000-0000-0000-000000000002'), '{}'::text[],
  'a player in no league has no league competition, so « À faire » keeps the next evening');

-- A member who left: the league no longer counts in their « À faire ».
select act_as('1777aaaa-0000-0000-0000-000000000003');
select leave_league((select league from lg));
select is(slugs_of('1777aaaa-0000-0000-0000-000000000003'), '{}'::text[],
  'a league the player left no longer counts in « À faire »');

-- Without a session.
reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
select is(slugs_or_refused('1777aaaa-0000-0000-0000-000000000001'), '{}'::text[],
  'a visitor without a session reads no competition of a player''s league');

select * from finish();
rollback;
