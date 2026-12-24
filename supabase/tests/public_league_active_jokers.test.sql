-- pgTAP: a joker of the public set turned off no longer blocks the public leagues (#2389). A
-- public league is created with the cards of its fixed set the admin left on, none replaced; all
-- off, it has no jokers. A card turned back on is not added to the leagues created meanwhile. A
-- direct call still gets only that set, a card turned off included. Private leagues keep their 5
-- active jokers. Every call goes straight to the API. Rolled back.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('c2389000-0000-0000-0000-000000000001', 'owner2389@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('c2389000-0000-0000-0000-000000000001', 'Owner2389', now());
insert into competitions (slug, name, starts_on, ends_on)
values ('pj2389', 'Public jokers 2389', current_date + 10, current_date + 11);

create temp table made (name text primary key, league uuid, code text);
grant all on made to authenticated;
create function pg_temp.jokers_of(p_name text) returns text[] language sql security definer as $$
  select coalesce(array_agg(kind order by kind), '{}') from league_jokers
  where league_id = (select league from made where name = p_name)
$$;
grant execute on function pg_temp.jokers_of(text) to authenticated;

-- Spy turned off by the admin.
update jokers set active = false where game = 'predictions' and kind = 'spy';
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub',
  'c2389000-0000-0000-0000-000000000001', 'role', 'authenticated', 'aal', 'aal2')::text, true);

insert into made select 'three', * from create_league('Publique trois 2389', array['pj2389'], true);
select is(pg_temp.jokers_of('three'), array['cocorico', 'outsider', 'safety_net'],
          'a public league is created with the 3 cards of its set still on');
select lives_ok($$ select create_league('Publique envoi 2389', array['pj2389'], true, '{}',
  array['outsider', 'cocorico', 'safety_net']) $$,
  'a public league takes the cards of its set still on, sent in any order');
select throws_ok($$ select create_league('Publique off 2389', array['pj2389'], true, '{}',
  array['safety_net', 'spy', 'outsider', 'cocorico']) $$, 'FT087', null,
  'a public league refuses a card turned off, even on a direct call');
select throws_ok($$ select create_league('Publique double 2389', array['pj2389'], true, '{}',
  array['safety_net', 'double', 'outsider', 'cocorico']) $$, 'FT087', null,
  'a public league refuses a replacement for the card turned off');
select throws_ok($$ select create_league('Publique part 2389', array['pj2389'], true, '{}',
  array['safety_net', 'outsider']) $$, 'FT087', null,
  'a public league refuses part of its active cards');

-- Private leagues: nothing changes, 5 active jokers.
select throws_ok($$ select create_league('Privée off 2389', array['pj2389'], false, '{}',
  array['double', 'all_or_nothing', 'safety_net', 'spy', 'outsider']) $$, 'FT087', null,
  'a private league still refuses a joker turned off');
insert into made select 'private', * from create_league('Privée 2389', array['pj2389'], false,
  '{}', array['double', 'all_or_nothing', 'safety_net', 'outsider', 'cocorico']);
select is(cardinality(pg_temp.jokers_of('private')), 5, 'a private league still has 5 jokers');

-- Every card of the public set turned off.
reset role;
update jokers set active = false
where game = 'predictions' and kind in ('safety_net', 'outsider', 'cocorico');
set local role authenticated;
select lives_ok($$ insert into made select 'none', * from create_league('Publique vide 2389',
  array['pj2389'], true) $$, 'a public league is created with every card of its set off');
select is(pg_temp.jokers_of('none'), '{}'::text[], 'that league has no jokers');
select throws_ok($$ select create_league('Publique chaos 2389', array['pj2389'], true, '{}',
  array['sabotage', 'mirror', 'double', 'all_or_nothing', 'chrono']) $$, 'FT087', null,
  'a public league still refuses another set (never a sabotage between strangers)');

-- Turned back on: the new public leagues get the card, not the ones created meanwhile.
reset role;
update jokers set active = true
where game = 'predictions' and kind in ('safety_net', 'spy', 'outsider', 'cocorico');
set local role authenticated;
insert into made select 'four', * from create_league('Publique quatre 2389', array['pj2389'], true);
select is(pg_temp.jokers_of('four'), array['cocorico', 'outsider', 'safety_net', 'spy'],
          'a public league created once the cards are back on has the 4');
select is(pg_temp.jokers_of('three'), array['cocorico', 'outsider', 'safety_net'],
          'a card turned back on is not added to the leagues created meanwhile');

select * from finish();
rollback;
