-- pgTAP: the jokers of a Manager league (#2212). A private league has exactly 5 distinct active
-- Manager jokers (the proposed selection without a choice), a public league the active cards of
-- its fixed set; only the creator changes them, while the mercato is not open; a joker the admin
-- turned off is refused at creation, at the change and when played; a joker turned on never joins
-- a league by itself, the creator is told; before joining, a code shows the jokers. Every call
-- goes straight to the API, as a player skipping the screens would. Rolled back.
begin;
select plan(31);

insert into auth.users (id, email) values
  ('c2212000-0000-0000-0000-000000000001', 'owner2212@example.test'),
  ('c2212000-0000-0000-0000-000000000002', 'friend2212@example.test'),
  ('c2212000-0000-0000-0000-000000000003', 'stranger2212@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('c2212000-0000-0000-0000-000000000001', 'Owner2212', now()),
  ('c2212000-0000-0000-0000-000000000002', 'Friend2212', now()),
  ('c2212000-0000-0000-0000-000000000003', 'Stranger2212', now());

-- Six season competitions, far ahead, eligible: a league of 4 is created on 3 or more.
insert into competitions (slug, name, starts_on, ends_on)
select 'mj2212-' || n, 'Saison 2212 ' || n, current_date + 30 + 7 * n, current_date + 30 + 7 * n
from generate_series(1, 6) n;
insert into manager_competitions (competition_id)
select id from competitions where slug like 'mj2212-%';

create function pg_temp.season() returns uuid[] language sql stable as $$
  select array_agg(id order by starts_on) from competitions where slug like 'mj2212-%'
$$;
create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'c2212000-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text,
    true)
$$;
create function pg_temp.jokers(p_league uuid) returns text[] language sql security definer as $$
  select array_agg(kind order by kind) from manager_league_jokers where league_id = p_league
$$;
create function pg_temp.code(p_league uuid) returns text language sql security definer as $$
  select invite_code from manager_leagues where id = p_league
$$;
grant execute on function pg_temp.season(), pg_temp.as_player(int), pg_temp.jokers(uuid),
  pg_temp.code(uuid) to authenticated;

create temp table made (name text primary key, league uuid);
grant all on made to authenticated;
create function pg_temp.league(p_name text) returns uuid language sql as $$
  select league from made where name = p_name
$$;
grant execute on function pg_temp.league(text) to authenticated;

set local role authenticated;
select pg_temp.as_player(1);

-- Creating a private league ---------------------------------------------------------------------
insert into made values ('proposed', create_manager_league('Proposee 2212', false, pg_temp.season()));
select is(pg_temp.jokers(pg_temp.league('proposed')),
          array['captain', 'coaching', 'express_transfer', 'extended_bench', 'home_advantage'],
          'a league created without touching the jokers has the proposed selection');
insert into made values ('mine', create_manager_league('Mienne 2212', false, pg_temp.season(), 4,
  array['scout', 'false_start', 'personal_best', 'captain', 'coaching']));
select is(pg_temp.jokers(pg_temp.league('mine')),
          array['captain', 'coaching', 'false_start', 'personal_best', 'scout'],
          'a league created with 5 jokers of its creator has those 5');
select throws_ok($$ select create_manager_league('Six 2212', false, pg_temp.season(), 4,
  array['captain', 'coaching', 'scout', 'false_start', 'personal_best', 'home_advantage']) $$,
  'FT087', null, 'a sixth joker is refused');
select throws_ok($$ select create_manager_league('Four 2212', false, pg_temp.season(), 4,
  array['captain', 'coaching', 'scout', 'false_start']) $$, 'FT087', null,
  'four jokers are refused');
select throws_ok($$ select create_manager_league('None 2212', false, pg_temp.season(), 4, '{}') $$,
  'FT087', null, 'no joker at all is refused');
select throws_ok($$ select create_manager_league('Twice 2212', false, pg_temp.season(), 4,
  array['captain', 'captain', 'scout', 'false_start', 'coaching']) $$, 'FT087', null,
  'a joker twice is refused');
select throws_ok($$ select create_manager_league('Unknown 2212', false, pg_temp.season(), 4,
  array['captain', 'boost', 'scout', 'false_start', 'coaching']) $$, 'FT087', null,
  'an unknown joker is refused');
select throws_ok($$ select create_manager_league('Pronos 2212', false, pg_temp.season(), 4,
  array['captain', 'double', 'scout', 'false_start', 'coaching']) $$, 'FT087', null,
  'a joker of the predictions is refused');
select throws_ok($$ select create_manager_league('Null 2212', false, pg_temp.season(), 4,
  array['captain', null, 'scout', 'false_start', 'coaching']) $$, 'FT087', null,
  'a null joker is refused');

-- A joker the admin turned off is refused at creation.
reset role;
update jokers set active = false where game = 'manager' and kind = 'scout';
set local role authenticated;
select throws_ok($$ select create_manager_league('Off 2212', false, pg_temp.season(), 4,
  array['captain', 'coaching', 'scout', 'false_start', 'personal_best']) $$, 'FT087', null,
  'a joker turned off is refused at creation');

-- Creating a public league ----------------------------------------------------------------------
insert into made values ('public-off', create_manager_league('Publique Off 2212', true,
  pg_temp.season()));
select is(pg_temp.jokers(pg_temp.league('public-off')),
          array['false_start', 'home_advantage', 'personal_best'],
          'a public league turned off a card of its set has the others, not a replacement');
reset role;
update jokers set active = true where game = 'manager' and kind = 'scout';
set local role authenticated;
insert into made values ('public', create_manager_league('Publique 2212', true, pg_temp.season()));
select is(pg_temp.jokers(pg_temp.league('public')),
          array['false_start', 'home_advantage', 'personal_best', 'scout'],
          'a public league has its 4 fixed jokers');
insert into made values ('public-sent', create_manager_league('Publique Envoyee 2212', true,
  pg_temp.season(), 4, array['scout', 'false_start', 'personal_best', 'home_advantage']));
select is(pg_temp.jokers(pg_temp.league('public-sent')),
          array['false_start', 'home_advantage', 'personal_best', 'scout'],
          'a public league may be sent its own set');
select throws_ok($$ select create_manager_league('Publique Autre 2212', true, pg_temp.season(), 4,
  array['captain', 'coaching', 'extended_bench', 'home_advantage', 'express_transfer']) $$,
  'FT087', null, 'a public league never receives another set by a direct call');

-- Changing the jokers ---------------------------------------------------------------------------
select lives_ok($$ select set_manager_league_jokers(pg_temp.league('proposed'),
  array['captain', 'coaching', 'scout', 'false_start', 'personal_best']) $$,
  'the creator changes the jokers while the mercato is not open');
select is(pg_temp.jokers(pg_temp.league('proposed')),
          array['captain', 'coaching', 'false_start', 'personal_best', 'scout'],
          'the league has the 5 new jokers');
select throws_ok($$ select set_manager_league_jokers(pg_temp.league('proposed'),
  array['captain', 'coaching', 'scout', 'false_start']) $$, 'FT087', null,
  'a change to four jokers is refused');
select throws_ok($$ select set_manager_league_jokers(pg_temp.league('proposed'),
  array['captain', 'coaching', 'scout', 'false_start', 'false_start']) $$, 'FT087', null,
  'a change with a joker twice is refused');
select throws_ok($$ select set_manager_league_jokers(pg_temp.league('public'),
  array['captain', 'coaching', 'scout', 'false_start', 'personal_best']) $$, 'FT088', null,
  'a public league never changes its jokers');

select pg_temp.as_player(2);
select throws_ok($$ select set_manager_league_jokers(pg_temp.league('proposed'),
  array['captain', 'coaching', 'extended_bench', 'false_start', 'personal_best']) $$, '42501',
  null, 'another player never changes the jokers');
select pg_temp.as_player(1);

reset role;
update jokers set active = false where game = 'manager' and kind = 'extended_bench';
set local role authenticated;
select throws_ok($$ select set_manager_league_jokers(pg_temp.league('proposed'),
  array['captain', 'coaching', 'extended_bench', 'false_start', 'personal_best']) $$, 'FT087',
  null, 'a joker turned off is refused at the change');

-- A joker turned on: offered to the creator, never added -----------------------------------------
-- (the league made the day before: in this transaction, now() is the same everywhere)
reset role;
update manager_leagues set created_at = now() - interval '1 day', jokers_seen_at = null
where id = pg_temp.league('proposed');
update jokers set active = true where game = 'manager' and kind = 'extended_bench';
set local role authenticated;
select is(manager_league_new_jokers(pg_temp.league('proposed')), array['extended_bench'],
          'the creator is told about a joker turned on since the last save');
select is(pg_temp.jokers(pg_temp.league('proposed')),
          array['captain', 'coaching', 'false_start', 'personal_best', 'scout'],
          'the joker turned on never joins the league by itself');
select set_manager_league_jokers(pg_temp.league('proposed'),
  array['captain', 'coaching', 'scout', 'false_start', 'personal_best']);
select is(manager_league_new_jokers(pg_temp.league('proposed')), '{}'::text[],
          'once the creator saved, unchanged, the offer goes');
select is(manager_league_new_jokers(pg_temp.league('public')), '{}'::text[],
          'a public league is never offered a joker');

-- Before joining: the jokers behind a code ------------------------------------------------------
select pg_temp.as_player(3);
select is((select jokers from manager_invite_status(pg_temp.code(pg_temp.league('mine')))),
          array['captain', 'false_start', 'coaching', 'personal_best', 'scout'],
          'a player sees the jokers of a league before joining it, in catalogue order');
select throws_ok($$ select manager_league_new_jokers(pg_temp.league('mine')) $$, '42501', null,
  'a stranger never reads the offer of a league');
select pg_temp.as_player(1);

-- The mercato opens: the choice is frozen ---------------------------------------------------------
reset role;
update manager_leagues set mercato_opened_at = now() where id = pg_temp.league('proposed');
set local role authenticated;
select throws_ok($$ select set_manager_league_jokers(pg_temp.league('proposed'),
  array['captain', 'coaching', 'extended_bench', 'false_start', 'personal_best']) $$, 'FT088',
  null, 'the jokers no longer change once the mercato is open');

-- A joker turned off is never played, even in a league that has it --------------------------------
reset role;
update jokers set active = false where game = 'manager' and kind in ('captain', 'express_transfer');
set local role authenticated;
select pg_temp.as_player(1);
select is((select array_agg(kind order by kind) from manager_league_jokers
           where league_id = pg_temp.league('proposed')),
          array['coaching', 'false_start', 'personal_best', 'scout'],
          'a player no longer reads a joker turned off in the hand of the league');
reset role;
select throws_ok(format($$insert into manager_joker_plays (league_id, user_id, competition_id, kind)
                         values (%L, 'c2212000-0000-0000-0000-000000000001', %L, 'captain')$$,
                        pg_temp.league('proposed'), (pg_temp.season())[1]),
  'FT045', null, 'a matchday joker turned off is refused when played');
select throws_ok(format($$insert into manager_express_transfers
                           (league_id, user_id, out_amount, in_amount)
                         values (%L, 'c2212000-0000-0000-0000-000000000001', 1, 1)$$,
                        (select league from made where name = 'proposed')),
  'FT045', null, 'a « Transfert express » turned off is refused when played');

select * from finish();
rollback;
