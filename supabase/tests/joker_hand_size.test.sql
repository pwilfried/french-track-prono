-- pgTAP: the hand of a private league when few jokers are left (#2549). A private league takes 5
-- active jokers, or every active one when fewer are left, in the predictions and in the Manager,
-- at its creation and when its creator changes the cards; with none, it has no card. Without a
-- choice, it gets those cards too. Every call goes straight to the API. Rolled back.
begin;
select plan(27);

insert into auth.users (id, email) values
  ('c2549000-0000-0000-0000-000000000001', 'owner2549@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('c2549000-0000-0000-0000-000000000001', 'Owner2549', now());
insert into competitions (slug, name, starts_on, ends_on)
select 'jh2549-' || n, 'Main 2549 ' || n, current_date + 30 + 7 * n, current_date + 30 + 7 * n
from generate_series(1, 6) n;
insert into manager_competitions (competition_id)
select id from competitions where slug like 'jh2549-%';

create temp table made (name text primary key, league uuid);
grant all on made to authenticated;
create function pg_temp.league(p_name text) returns uuid language sql as $$
  select league from made where name = p_name
$$;
create function pg_temp.season() returns uuid[] language sql stable as $$
  select array_agg(id order by starts_on) from competitions where slug like 'jh2549-%'
$$;
create function pg_temp.jokers(p_name text) returns text[] language sql security definer as $$
  select coalesce(array_agg(kind order by kind), '{}')
  from (select league_id, kind from league_jokers
        union all select league_id, kind from manager_league_jokers) j
  where league_id = (select league from made where name = p_name)
$$;
-- Leaves only these jokers on, in both games.
create function pg_temp.leave_on(p_jokers text[]) returns void
language sql security definer as $$
  update jokers set active = kind = any(p_jokers)
  where active is distinct from (kind = any(p_jokers))
$$;
create function pg_temp.pronos(p_name text, p_jokers text[]) returns void language sql as $$
  insert into made select p_name, league_id
  from create_league('Pronos 2549', array['jh2549-1'], false, '{}', p_jokers)
$$;
create function pg_temp.manager(p_name text, p_jokers text[]) returns void language sql as $$
  insert into made values (p_name, create_manager_league('Manager 2549', false, pg_temp.season(),
                                                         4, p_jokers))
$$;
grant execute on function pg_temp.league(text), pg_temp.season(), pg_temp.jokers(text),
  pg_temp.leave_on(text[]), pg_temp.pronos(text, text[]), pg_temp.manager(text, text[])
  to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub',
  'c2549000-0000-0000-0000-000000000001', 'role', 'authenticated', 'aal', 'aal2')::text, true);

-- Exactly 5 jokers on: still 5 cards ------------------------------------------------------------
select pg_temp.leave_on(array['sabotage', 'mirror', 'chrono', 'cocorico', 'spy',
  'captain', 'coaching', 'scout', 'false_start', 'personal_best']);
select throws_ok($$ select pg_temp.pronos('x', array['sabotage', 'mirror', 'chrono', 'cocorico']) $$,
  'FT087', null, 'with 5 jokers on, 4 cards are refused');
select throws_ok($$ select pg_temp.manager('x', array['captain', 'coaching', 'scout',
  'false_start']) $$, 'FT087', null, 'Manager: with 5 jokers on, 4 cards are refused');
select lives_ok($$ select pg_temp.pronos('five', null) $$,
  'with 5 jokers on, a league is created without choosing');
select is(pg_temp.jokers('five'), array['chrono', 'cocorico', 'mirror', 'sabotage', 'spy'],
  '…with those 5');
select lives_ok($$ select pg_temp.manager('m-five', null) $$,
  'Manager: with 5 jokers on, a league is created without choosing');
select is(pg_temp.jokers('m-five'),
  array['captain', 'coaching', 'false_start', 'personal_best', 'scout'], '…with those 5');

-- Fewer than 5: all the ones left ---------------------------------------------------------------
select pg_temp.leave_on(array['sabotage', 'mirror', 'chrono', 'captain', 'scout']);
select lives_ok($$ select pg_temp.pronos('three', array['chrono', 'sabotage', 'mirror']) $$,
  'with 3 jokers on, a private league is created with the 3');
select is(pg_temp.jokers('three'), array['chrono', 'mirror', 'sabotage'], '…and has them');
select lives_ok($$ select pg_temp.manager('m-two', array['scout', 'captain']) $$,
  'Manager: with 2 jokers on, a private league is created with the 2');
select is(pg_temp.jokers('m-two'), array['captain', 'scout'], '…and has them');
select throws_ok($$ select pg_temp.pronos('x', array['sabotage', 'mirror']) $$, 'FT087', null,
  'part of the jokers left is refused');
select throws_ok($$ select pg_temp.manager('x', array['captain']) $$, 'FT087', null,
  'Manager: part of the jokers left is refused');
select throws_ok($$ select pg_temp.pronos('x', array['sabotage', 'mirror', 'mirror']) $$,
  'FT087', null, 'a card twice does not make up the hand');
select throws_ok($$ select pg_temp.pronos('x', array['sabotage', 'mirror', 'double']) $$,
  'FT087', null, 'nor does a joker turned off');
select throws_ok($$ select pg_temp.pronos('x', array['sabotage', 'mirror', 'captain']) $$,
  'FT087', null, 'nor does a joker of the other game');
select throws_ok($$ select pg_temp.pronos('x',
  array['sabotage', 'mirror', 'chrono', 'double', 'spy']) $$, 'FT087', null,
  'nor are cards turned off accepted on top');

-- The creator changes the cards of a league made before.
select throws_ok($$ select set_league_jokers(pg_temp.league('five'), array['sabotage']) $$,
  'FT087', null, 'the creator cannot keep part of the jokers left');
select set_league_jokers(pg_temp.league('five'), array['sabotage', 'mirror', 'chrono']);
select is(pg_temp.jokers('five'), array['chrono', 'mirror', 'sabotage'],
  'the creator changes the cards for the 3 left');
select set_manager_league_jokers(pg_temp.league('m-five'), array['captain', 'scout']);
select is(pg_temp.jokers('m-five'), array['captain', 'scout'],
  'Manager: the creator changes the cards for the 2 left');

-- None left -------------------------------------------------------------------------------------
select pg_temp.leave_on('{}');
select lives_ok($$ select pg_temp.pronos('none', null) $$,
  'with no joker on, a private league is created without choosing');
select is(pg_temp.jokers('none'), '{}'::text[], '…without a card');
select lives_ok($$ select pg_temp.manager('m-none', '{}') $$,
  'Manager: with no joker on, a private league is created with no card sent');
select is(pg_temp.jokers('m-none'), '{}'::text[], '…without a card');
select throws_ok($$ select pg_temp.pronos('x', array['double']) $$, 'FT087', null,
  'a joker turned off is still refused');
select throws_ok($$ select set_league_jokers(pg_temp.league('three'), null) $$, 'FT087', null,
  'a change needs a hand, even an empty one');

-- Rights ----------------------------------------------------------------------------------------
reset role;
select is(has_function_privilege('authenticated', 'private.check_joker_hand(text, text[])',
  'execute'), false, 'a player cannot call the check directly');
select is(has_function_privilege('authenticated', 'private.default_joker_hand(text, text[])',
  'execute'), false, 'nor the hand by default');

select * from finish();
rollback;
