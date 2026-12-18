-- pgTAP: break-check of v0.54 (#1849). « Pour tes ligues : <noms> » and « Compte dans <noms> »
-- (#1842) read the names of the player's leagues on their session, through
-- league_members → leagues(name) → league_competitions → competitions (myLeagues of the « Mes
-- pronos » reader). This replays that read as an attacker would, straight on the database: another
-- player's id, a co-member asking for the other leagues of a friend, a public league the attacker
-- is not in, a member who left, a member removed by the creator, no session.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(9);

insert into auth.users (id, email) values
  ('1849aaaa-0000-0000-0000-000000000001', 'owner-names@example.test'),
  ('1849aaaa-0000-0000-0000-000000000002', 'friend-names@example.test'),
  ('1849aaaa-0000-0000-0000-000000000003', 'outsider-names@example.test'),
  ('1849aaaa-0000-0000-0000-000000000004', 'leaver-names@example.test'),
  ('1849aaaa-0000-0000-0000-000000000005', 'removed-names@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('1849aaaa-0000-0000-0000-000000000001', 'Chef', now()),
  ('1849aaaa-0000-0000-0000-000000000002', 'Copain', now()),
  ('1849aaaa-0000-0000-0000-000000000003', 'Curieux', now()),
  ('1849aaaa-0000-0000-0000-000000000004', 'Partant', now()),
  ('1849aaaa-0000-0000-0000-000000000005', 'Exclu', now());

-- A coming competition with a final still to predict.
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('test-names-scope', 'Test', current_date + 1, current_date + 3)
  returning id
)
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select id, 'test-names-scope-100m', '100 m', 'M', 'final', now() + interval '2 days',
       now() + interval '2 days'
from c;

create temp table lg (name text, league uuid, code text);
grant all on lg to authenticated;

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;

-- The read of the « Mes pronos » reader (myLeagues), for any player id: the names it returns.
create function names_of(p_user uuid) returns text[] language sql as $$
  select coalesce(array_agg(distinct l.name order by l.name), '{}')
  from league_members m
  join leagues l on l.id = m.league_id
  join league_competitions lc on lc.league_id = l.id
  join competitions c on c.id = lc.competition_id
  where m.user_id = p_user
$$;
-- Without a session the read is either refused or empty: both reveal nothing.
create function names_or_refused(p_user uuid) returns text[] language plpgsql as $$
begin
  return names_of(p_user);
exception when insufficient_privilege then
  return '{}';
end $$;
grant execute on function names_of(uuid), names_or_refused(uuid) to authenticated, anon;

set local role authenticated;
-- The owner creates a private league shared with a friend, a secret private one, and a public one.
select act_as('1849aaaa-0000-0000-0000-000000000001');
insert into lg select 'shared', * from create_league('Ligue partagée', array['test-names-scope'], false);
insert into lg select 'secret', * from create_league('Ligue secrète', array['test-names-scope'], false);
insert into lg select 'public', * from create_league('Ligue ouverte', array['test-names-scope'], true);
select act_as('1849aaaa-0000-0000-0000-000000000002');
select join_league((select code from lg where name = 'shared'));
select act_as('1849aaaa-0000-0000-0000-000000000004');
select join_league((select code from lg where name = 'secret'));
select act_as('1849aaaa-0000-0000-0000-000000000005');
select join_league((select code from lg where name = 'secret'));

select act_as('1849aaaa-0000-0000-0000-000000000001');
select is(names_of('1849aaaa-0000-0000-0000-000000000001'),
  array['Ligue ouverte', 'Ligue partagée', 'Ligue secrète'],
  'a member reads the names of their own leagues');

-- An outsider asks with the owner's id: row level security hides every league name.
select act_as('1849aaaa-0000-0000-0000-000000000003');
select is(names_of('1849aaaa-0000-0000-0000-000000000001'), '{}'::text[],
  'an outsider does not read the league names of another player');
select is((select count(*) from leagues where id = (select league from lg where name = 'secret')),
  0::bigint, 'an outsider reads no private league name directly');
select is(names_of('1849aaaa-0000-0000-0000-000000000003'), '{}'::text[],
  'a public league the player has not joined is not « in their leagues »');

-- A friend asks with the owner's id: only the league they share, never the owner's other ones.
select act_as('1849aaaa-0000-0000-0000-000000000002');
select is(names_of('1849aaaa-0000-0000-0000-000000000001'), array['Ligue partagée'],
  'a co-member reads only the league they share, not the other private leagues of a friend');

-- A member who left: the league name no longer comes back.
select act_as('1849aaaa-0000-0000-0000-000000000004');
select leave_league((select league from lg where name = 'secret'));
select is(names_of('1849aaaa-0000-0000-0000-000000000004'), '{}'::text[],
  'a league the player left is no longer named in their « À faire »');

-- A member removed by the creator: same.
select act_as('1849aaaa-0000-0000-0000-000000000001');
select remove_league_member((select league from lg where name = 'secret'),
                            '1849aaaa-0000-0000-0000-000000000005');
select act_as('1849aaaa-0000-0000-0000-000000000005');
select is(names_of('1849aaaa-0000-0000-0000-000000000005'), '{}'::text[],
  'a league the player was removed from is no longer named in their « À faire »');
select is(names_of('1849aaaa-0000-0000-0000-000000000001'), '{}'::text[],
  'a removed member does not read the league names of the creator any more');

-- Without a session.
reset role;
set local role anon;
select set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
select is(names_or_refused('1849aaaa-0000-0000-0000-000000000001'), '{}'::text[],
  'a visitor without a session reads no league name of a player');

select * from finish();
rollback;
