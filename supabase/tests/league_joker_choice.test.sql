-- pgTAP: the jokers chosen by the creator of a league (#2043). A private league has exactly 5
-- distinct active jokers (« Classique » without a choice), a public league its 4 fixed ones; only
-- the creator changes them, before the first locked event of the league; a card taken out leaves
-- the podiums in the same transaction and the feed tells it; a joker the admin turned off is
-- refused everywhere; before joining, a code shows the jokers only. Every call goes straight to
-- the API, as a player skipping the screens would. Rolled back.
begin;
select plan(38);

insert into auth.users (id, email) values
  ('c2043000-0000-0000-0000-000000000001', 'owner2043@example.test'),
  ('c2043000-0000-0000-0000-000000000002', 'friend2043@example.test'),
  ('c2043000-0000-0000-0000-000000000003', 'stranger2043@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('c2043000-0000-0000-0000-000000000001', 'Owner2043', now()),
  ('c2043000-0000-0000-0000-000000000002', 'Friend2043', now()),
  ('c2043000-0000-0000-0000-000000000003', 'Stranger2043', now());

-- A coming competition with two events: e1 locks first, e2 later.
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('jc2043', 'Jokers 2043', current_date + 10, current_date + 11) returning id
)
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select v.id::uuid, c.id, v.slug, '100 m', 'F', 'final', now() + interval '10 days',
       now() + interval '10 days' - interval '5 minutes'
from c, (values ('c2043000-0000-0000-0000-0000000000e1', 'jc2043-e1'),
                ('c2043000-0000-0000-0000-0000000000e2', 'jc2043-e2')) as v(id, slug);
insert into entries (event_id, athlete_id)
select e.id, x.athlete_id
from events e, entries x
where e.slug like 'jc2043-%' and x.event_id = (select id from events where slug = 'f-100m');

create temp table made (name text primary key, league uuid, code text);
grant all on made to authenticated;

create function jc_act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function jc_jokers(p_name text) returns text[] language sql security definer as $$
  select array_agg(kind order by kind) from league_jokers
  where league_id = (select league from made where name = p_name)
$$;
create function jc_league(p_name text) returns uuid language sql as $$
  select league from made where name = p_name
$$;
grant execute on function jc_act_as(text), jc_jokers(text), jc_league(text) to authenticated;

set local role authenticated;
select jc_act_as('c2043000-0000-0000-0000-000000000001');

-- Creating a league ---------------------------------------------------------------------------
insert into made select 'classic', * from create_league('Classique 2043', array['jc2043']);
select is(jc_jokers('classic'),
          array['all_or_nothing', 'double', 'outsider', 'safety_net', 'spy'],
          'a league created without touching the jokers has the Classique set');
insert into made select 'chaos', * from create_league('Chaos 2043', array['jc2043'], false, '{}',
  array['sabotage', 'mirror', 'double', 'all_or_nothing', 'chrono']);
select is(jc_jokers('chaos'), array['all_or_nothing', 'chrono', 'double', 'mirror', 'sabotage'],
          'a league created with the Chaos set has those 5 jokers');
select throws_ok($$ select create_league('Six 2043', array['jc2043'], false, '{}',
  array['double', 'all_or_nothing', 'safety_net', 'spy', 'outsider', 'chrono']) $$, 'FT087', null,
  'a sixth joker is refused');
select throws_ok($$ select create_league('Four 2043', array['jc2043'], false, '{}',
  array['double', 'all_or_nothing', 'safety_net', 'spy']) $$, 'FT087', null,
  'four jokers are refused');
select throws_ok($$ select create_league('None 2043', array['jc2043'], false, '{}', '{}') $$,
  'FT087', null, 'no joker at all is refused');
select throws_ok($$ select create_league('Twice 2043', array['jc2043'], false, '{}',
  array['double', 'double', 'safety_net', 'spy', 'outsider']) $$, 'FT087', null,
  'a joker twice is refused');
select throws_ok($$ select create_league('Unknown 2043', array['jc2043'], false, '{}',
  array['double', 'boost', 'safety_net', 'spy', 'outsider']) $$, 'FT087', null,
  'an unknown joker is refused');
select throws_ok($$ select create_league('Manager 2043', array['jc2043'], false, '{}',
  array['double', 'captain', 'safety_net', 'spy', 'outsider']) $$, 'FT087', null,
  'a joker of the Manager is refused');
select throws_ok($$ select create_league('Null 2043', array['jc2043'], false, '{}',
  array['double', null, 'safety_net', 'spy', 'outsider']) $$, 'FT087', null,
  'a missing joker is refused');
select is((select count(*)::int from leagues where name like '% 2043' and owner_id = auth.uid()), 2,
          'a refused set creates no league');

-- Public leagues: the 4 fixed jokers only.
insert into made select 'public', * from create_league('Publique 2043', array['jc2043'], true);
select is(jc_jokers('public'), array['cocorico', 'outsider', 'safety_net', 'spy'],
          'a public league has the 4 fixed jokers');
select throws_ok($$ select create_league('Publique chaos 2043', array['jc2043'], true, '{}',
  array['sabotage', 'mirror', 'double', 'all_or_nothing', 'chrono']) $$, 'FT087', null,
  'a public league refuses another set (never a sabotage between strangers)');
select throws_ok($$ select create_league('Publique trois 2043', array['jc2043'], true, '{}',
  array['safety_net', 'spy', 'outsider']) $$, 'FT087', null,
  'a public league refuses part of its set');
select lives_ok($$ select create_league('Publique ordre 2043', array['jc2043'], true, '{}',
  array['cocorico', 'spy', 'safety_net', 'outsider']) $$,
  'a public league takes its 4 jokers in any order');

-- A joker the admin turned off is refused at creation.
reset role;
update jokers set active = false where game = 'predictions' and kind = 'chrono';
set local role authenticated;
select jc_act_as('c2043000-0000-0000-0000-000000000001');
select throws_ok($$ select create_league('Off 2043', array['jc2043'], false, '{}',
  array['sabotage', 'mirror', 'double', 'all_or_nothing', 'chrono']) $$, 'FT087', null,
  'a joker turned off by the admin is refused at creation');

-- Changing the jokers ---------------------------------------------------------------------------
-- Friend joins the Classique league, predicts e2 in it and puts the « Double » down.
reset role;
insert into league_members (league_id, user_id)
values (jc_league('classic'), 'c2043000-0000-0000-0000-000000000002');
insert into predictions (user_id, event_id, p1, p2, p3)
select 'c2043000-0000-0000-0000-000000000002', e.id, a[1], a[2], a[3]
from events e,
     lateral (select array_agg(athlete_id order by athlete_id) a from entries where event_id = e.id) x
where e.slug = 'jc2043-e2';
insert into league_predictions (league_id, user_id, event_id)
values (jc_league('classic'), 'c2043000-0000-0000-0000-000000000002',
        'c2043000-0000-0000-0000-0000000000e2');
set local role authenticated;
select jc_act_as('c2043000-0000-0000-0000-000000000002');
select play_league_joker(jc_league('classic'), 'c2043000-0000-0000-0000-0000000000e2', 'double');

select throws_ok($$ select play_league_joker(jc_league('classic'),
  'c2043000-0000-0000-0000-0000000000e2', 'sabotage', 'c2043000-0000-0000-0000-000000000001') $$,
  'FT045', null, 'a joker the league does not have cannot be put down');
select is(league_jokers_editable(jc_league('classic')), true,
          'a member reads that the jokers can still change');
select throws_ok($$ select set_league_jokers(jc_league('classic'),
  array['sabotage', 'mirror', 'double', 'all_or_nothing', 'outsider']) $$, '42501', null,
  'a member who is not the creator cannot change the jokers');
select jc_act_as('c2043000-0000-0000-0000-000000000003');
select throws_ok($$ select set_league_jokers(jc_league('classic'),
  array['sabotage', 'mirror', 'double', 'all_or_nothing', 'outsider']) $$, '42501', null,
  'a player outside the league cannot change the jokers');
select throws_ok($$ select league_jokers_editable(jc_league('classic')) $$, '42501', null,
  'a player outside the league does not read whether the jokers can change');

select jc_act_as('c2043000-0000-0000-0000-000000000001');
select throws_ok($$ select set_league_jokers(jc_league('classic'),
  array['sabotage', 'mirror', 'double', 'all_or_nothing']) $$, 'FT087', null,
  'the creator cannot keep 4 jokers');
select throws_ok($$ select set_league_jokers(jc_league('public'),
  array['sabotage', 'mirror', 'double', 'all_or_nothing', 'outsider']) $$, 'FT088', null,
  'the jokers of a public league never change');
select throws_ok($$ select set_league_jokers(jc_league('classic'),
  array['sabotage', 'mirror', 'spy', 'all_or_nothing', 'chrono']) $$, 'FT087', null,
  'a joker turned off by the admin is refused at the change');

-- The creator swaps « Double » and « Filet » for « Sabotage » and « Miroir ».
select lives_ok($$ select set_league_jokers(jc_league('classic'),
  array['sabotage', 'mirror', 'spy', 'all_or_nothing', 'outsider']) $$,
  'the creator changes the jokers before the first lock');
select is(jc_jokers('classic'), array['all_or_nothing', 'mirror', 'outsider', 'sabotage', 'spy'],
          'the league has the new jokers');
reset role;
select is((select count(*)::int from league_joker_plays where league_id = jc_league('classic')), 0,
          'the Double taken out left the podium it was put on');
select is((select count(*)::int from league_predictions where league_id = jc_league('classic')), 1,
          'the podium stays in the league');
select is((select data from league_moments
           where league_id = jc_league('classic') and kind = 'jokers_changed'),
          '{"jokers_added": ["mirror", "sabotage"], "jokers_removed": ["double", "safety_net"]}'::jsonb,
          'the feed tells the members which jokers came and went');
set local role authenticated;
select jc_act_as('c2043000-0000-0000-0000-000000000001');
select set_league_jokers(jc_league('classic'),
  array['outsider', 'spy', 'all_or_nothing', 'mirror', 'sabotage']);
reset role;
select is((select count(*)::int from league_moments
           where league_id = jc_league('classic') and kind = 'jokers_changed'), 1,
          'the same jokers again tell nothing');

-- A joker of the league the admin turned off is not put down.
update jokers set active = false where game = 'predictions' and kind = 'outsider';
set local role authenticated;
select jc_act_as('c2043000-0000-0000-0000-000000000002');
select throws_ok($$ select play_league_joker(jc_league('classic'),
  'c2043000-0000-0000-0000-0000000000e2', 'outsider') $$, 'FT045', null,
  'a joker turned off by the admin is refused when put down');

-- The first event of the league locks: the choice is frozen.
reset role;
-- now() is the time of the transaction, when the league was created: e1 locks right then.
update events set lock_at = now(), starts_at = now() + interval '1 hour'
where id = 'c2043000-0000-0000-0000-0000000000e1';
set local role authenticated;
select jc_act_as('c2043000-0000-0000-0000-000000000001');
select throws_ok($$ select set_league_jokers(jc_league('classic'),
  array['safety_net', 'spy', 'all_or_nothing', 'mirror', 'double']) $$, 'FT088', null,
  'the jokers no longer change after the first lock of the league');
select is(league_jokers_editable(jc_league('classic')), false,
          'the creator reads that the jokers are frozen');

-- Before joining: the jokers of the code, and the limit of wrong codes ---------------------------
select jc_act_as('c2043000-0000-0000-0000-000000000003');
select is(league_invite_jokers((select code from made where name = 'chaos')),
          array['double', 'all_or_nothing', 'sabotage', 'mirror', 'chrono'],
          'a code shows the jokers of its league, in the order of the catalogue');
select is(league_invite_jokers('ZZZZZZ'), null, 'an unknown code shows nothing');
select is((select count(*)::int from (select league_invite_status('YYYY' || lpad(n::text, 2, '0'))
                                      from generate_series(1, 9) n) x), 9,
          'nine more wrong codes are counted');
select throws_ok($$ select league_invite_jokers((select code from made where name = 'chaos')) $$,
  'FT012', null, 'after 10 wrong codes in an hour the jokers of a code are not shown either');

-- A visitor calls nothing.
set local role anon;
select throws_ok($$ select set_league_jokers('c2043000-0000-0000-0000-0000000000a1',
  array['sabotage', 'mirror', 'double', 'all_or_nothing', 'outsider']) $$, '42501', null,
  'a visitor cannot change the jokers of a league');
select throws_ok($$ select league_invite_jokers('ZZZZZZ') $$, '42501', null,
  'a visitor does not read the jokers of a code');

select * from finish();
rollback;
