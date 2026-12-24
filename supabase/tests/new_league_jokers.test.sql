-- pgTAP: a joker the admin turns on (#2043, « Quand un nouveau joker est activé »). It is stamped
-- « Nouveau », never joins a league by itself, and is offered to the creator of a private league
-- not started yet only, until the creator saves the league's cards; once the league started,
-- nothing moves. A joker turned off is refused at creation, at a change and when put down. Every
-- call goes straight to the API. Rolled back.
begin;
select plan(16);

insert into auth.users (id, email) values
  ('c2043100-0000-0000-0000-000000000001', 'owner20431@example.test'),
  ('c2043100-0000-0000-0000-000000000002', 'friend20431@example.test'),
  ('c2043100-0000-0000-0000-000000000003', 'admin20431@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c2043100-0000-0000-0000-000000000001', 'Owner20431', now(), false),
  ('c2043100-0000-0000-0000-000000000002', 'Friend20431', now(), false),
  ('c2043100-0000-0000-0000-000000000003', 'Admin20431', now(), true);

-- A coming competition with one event.
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('nj2043', 'New jokers 2043', current_date + 10, current_date + 11) returning id
)
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select 'c2043100-0000-0000-0000-0000000000e1', c.id, 'nj2043-e1', '100 m', 'F', 'final',
       now() + interval '10 days', now() + interval '10 days' - interval '5 minutes'
from c;

create temp table made (name text primary key, league uuid, code text);
grant all on made to authenticated;

create function nj_act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function nj_league(p_name text) returns uuid language sql as $$
  select league from made where name = p_name
$$;
grant execute on function nj_act_as(text), nj_league(text) to authenticated;

-- The jokers on since the start are not new.
select is((select count(*)::int from jokers where activated_at is not null), 0,
          'the jokers on since the start carry no activation date');

set local role authenticated;
select nj_act_as('c2043100-0000-0000-0000-000000000003');
select set_joker_active('predictions', 'cocorico', false);
select nj_act_as('c2043100-0000-0000-0000-000000000001');

-- A joker turned off is refused at creation.
select throws_ok($$select * from create_league('Off 2043', array['nj2043'], false, '{}',
  array['cocorico', 'double', 'all_or_nothing', 'safety_net', 'spy'])$$, 'FT087', null,
  'a joker the admin turned off is refused at creation');

insert into made select 'early', * from create_league('Early 2043', array['nj2043']);
insert into made select 'started', * from create_league('Started 2043', array['nj2043']);
select is(league_new_jokers(nj_league('early')), '{}'::text[],
          'nothing is offered while no joker was turned on');
select throws_ok($$select set_league_jokers(nj_league('early'),
  array['cocorico', 'double', 'all_or_nothing', 'safety_net', 'spy'])$$, 'FT087', null,
  'a joker the admin turned off is refused at a change');

-- The leagues were created yesterday; the admin turns the cocorico on today.
reset role;
update leagues set created_at = now() - interval '1 day'
where id in (select league from made);
insert into league_members (league_id, user_id)
values (nj_league('early'), 'c2043100-0000-0000-0000-000000000002');
set local role authenticated;
select nj_act_as('c2043100-0000-0000-0000-000000000003');
select set_joker_active('predictions', 'cocorico', true);
select isnt((select activated_at from jokers where game = 'predictions' and kind = 'cocorico'),
            null, 'turning a joker on stamps it');

select nj_act_as('c2043100-0000-0000-0000-000000000001');
insert into made select 'nj_public', * from create_league('Public 2043', array['nj2043'], true);
select ok(not ('cocorico' = any(array(select kind from league_jokers
                                      where league_id = nj_league('early')))),
          'a joker turned on never joins a league by itself');
select is((select count(*)::int from league_jokers where league_id = nj_league('early')), 5,
          'the hand stays at 5 cards');
select is(league_new_jokers(nj_league('early')), array['cocorico'],
          'the creator of a league not started is offered the joker turned on');
select is(league_new_jokers(nj_league('nj_public')), '{}'::text[],
          'a public league keeps its fixed jokers: nothing is offered');

select nj_act_as('c2043100-0000-0000-0000-000000000002');
select is(league_new_jokers(nj_league('early')), '{}'::text[],
          'a member who is not the creator is offered nothing');
select throws_ok($$select league_new_jokers(nj_league('started'))$$, '42501', null,
                 'outside the league, the call is refused');
set local role anon;
select throws_ok($$select league_new_jokers('c2043100-0000-0000-0000-0000000000e1')$$,
  '42501', null, 'without a session, the call is refused');
reset role;

-- A league whose event is locked: nothing moves.
update events set lock_at = now() - interval '1 minute'
where id = 'c2043100-0000-0000-0000-0000000000e1';
-- Only « started » counts the event once locked: « early » gets its own open event back below.
update league_competitions set added_at = now() - interval '2 days'
where league_id = nj_league('started');
set local role authenticated;
select nj_act_as('c2043100-0000-0000-0000-000000000001');
select is(league_new_jokers(nj_league('started')), '{}'::text[],
          'once the first event of the league is locked, nothing is offered');
reset role;
update events set lock_at = now() + interval '10 days'
where id = 'c2043100-0000-0000-0000-0000000000e1';

-- The creator saves the cards, unchanged: the joker is no longer offered.
set local role authenticated;
select nj_act_as('c2043100-0000-0000-0000-000000000001');
select lives_ok($$select set_league_jokers(nj_league('early'),
  array['double', 'all_or_nothing', 'safety_net', 'spy', 'outsider'])$$,
  'the creator keeps the same cards');
select is(league_new_jokers(nj_league('early')), '{}'::text[],
          'once the creator saved the cards, the joker is no longer offered');

-- The creator swaps a card for the new joker.
select lives_ok($$select set_league_jokers(nj_league('early'),
  array['double', 'all_or_nothing', 'safety_net', 'spy', 'cocorico'])$$,
  'the creator swaps a card for the joker turned on');

select * from finish();
rollback;
