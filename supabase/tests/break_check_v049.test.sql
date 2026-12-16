-- pgTAP: break check of v0.49 (#1623). The restyled league screens (create, join with a code,
-- Discover) call create_league, league_invite_status, join_league and join_public_league; a
-- player who skips them and calls the API directly is repelled. Rolled back.
begin;
select plan(16);

insert into auth.users (id, email) values
  ('b0490000-0000-0000-0000-000000000001', 'owner049@example.test'),
  ('b0490000-0000-0000-0000-000000000002', 'guesser049@example.test'),
  ('b0490000-0000-0000-0000-000000000003', 'sneak049@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('b0490000-0000-0000-0000-000000000001', 'Owner049', now()),
  ('b0490000-0000-0000-0000-000000000002', 'Guesser049', now()),
  ('b0490000-0000-0000-0000-000000000003', 'Sneak049', now());

-- A coming competition with an event still to predict, and a private league on it.
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('bc049', 'Break 049', current_date + 10, current_date + 11) returning id
)
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, 'bc049-f-100m', '100 m', 'F', 'final', now() + interval '10 days',
       now() + interval '10 days' - interval '5 minutes'
from c;

create temp table priv (league uuid, code text);
grant all on priv to anon, authenticated;

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;

set local role authenticated;
select act_as('b0490000-0000-0000-0000-000000000001');
insert into priv select * from create_league('Entre nous 049', array['bc049']);

-- League names out of bounds, sent straight to create_league --------------------------------------
select throws_ok($$ select create_league('', array['bc049']) $$, '23514', null,
  'an empty league name is refused');
select throws_ok($$ select create_league('     ', array['bc049']) $$, '23514', null,
  'a league name of spaces only is refused');
select throws_ok($$ select create_league('  A  ', array['bc049']) $$, '23514', null,
  'a one-letter league name is refused, once trimmed');
select throws_ok($$ select create_league(repeat('A', 41), array['bc049']) $$, '23514', null,
  'a league name of 41 characters is refused');
select throws_ok($$ select create_league(null, array['bc049']) $$, '23502', null,
  'a league without a name is refused');
select lives_ok($$ select create_league(repeat('É', 40), array['bc049']) $$,
  'a league name of 40 characters, accents included, is accepted');

-- Leagues and members written without the functions ----------------------------------------------
select act_as('b0490000-0000-0000-0000-000000000003');
select throws_ok(
  $$ insert into league_members (league_id, user_id) values ((select league from priv), auth.uid()) $$,
  '42501', null, 'a player cannot slip into a private league by writing its members');
select throws_ok($$ select enter_league((select league from priv)) $$, '42501', null,
  'a player cannot enter a private league by its id, without the code');
select throws_ok($$ select join_public_league((select league from priv)) $$, 'P0002', null,
  'a private league cannot be joined as a public one');
-- Refused or silently ignored: either way the row must not change.
do $$ begin
  update leagues set is_public = true, name = 'Ligue officielle' where id = (select league from priv);
exception when insufficient_privilege then null;
end $$;
reset role;
select is((select name || '/' || is_public::text from leagues where id = (select league from priv)),
  'Entre nous 049/false', 'writing the league row directly changes nothing');
set local role authenticated;

-- Invite codes guessed in a burst through the status check of the join screen ---------------------
select act_as('b0490000-0000-0000-0000-000000000002');
select is((select count(*)::int from generate_series(1, 10) n
           where league_invite_status('QQQQ' || lpad(n::text, 2, '3')) is null), 10,
  'ten wrong codes checked are answered, and each one is counted');
select throws_ok($$ select league_invite_status('QQQQ99') $$, 'FT012', null,
  'the eleventh code checked in the hour is refused');
select throws_ok($$ select join_league((select code from priv)) $$, 'FT012', null,
  'checking codes and joining share the counter: even the right code waits for the hour');
select is((select count(*)::int from league_members
           where league_id = (select league from priv) and user_id = auth.uid()), 0,
  'the guesser did not get in');

-- A visitor --------------------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok($$ select league_invite_status('QQQQ22') $$, '42501', null,
  'a visitor cannot check a code');
select throws_ok($$ select join_league('QQQQ22') $$, '42501', null,
  'a visitor cannot join with a code');

select * from finish();
rollback;
