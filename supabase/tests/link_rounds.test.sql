-- pgTAP (#3048): each round leads to the next one of its race by itself, the admin chooses when there
-- are two, and a final stays closed as long as one round before it, linked or not, has no result.
-- Everything is rolled back at the end.
begin;
select plan(25);

insert into auth.users (id, email) values
  ('30480000-0000-0000-0000-000000000001', 'rounds-player@example.test'),
  ('30480000-0000-0000-0000-000000000002', 'rounds-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('30480000-0000-0000-0000-000000000001', 'Joueur 3048', now()),
  ('30480000-0000-0000-0000-000000000002', 'Admin 3048', now());
update profiles set is_admin = true where id = '30480000-0000-0000-0000-000000000002';
insert into competitions (slug, name, starts_on, ends_on, is_draft, odds_enabled)
  values ('t3048', 'Tours 3048', current_date + 1, current_date + 9, false, false);

-- What an event leads to, by slug.
create function pg_temp.next_of(p_slug text) returns text language sql as $$
  select n.slug from public.events e join public.events n on n.id = e.parent_id where e.slug = p_slug
$$;
create function pg_temp.open(p_slug text) returns boolean language sql as $$
  select public.is_predictable(id) from public.events where slug = p_slug
$$;
create function pg_temp.add(p_slug text, p_round text, p_gender text default 'F') returns text
language sql as $$
  select public.admin_add_event('t3048', p_slug, '100 m', p_gender, p_round, now() + interval '3 days',
                                now() + interval '3 days')
$$;
create function pg_temp.run(p_slug text) returns void language sql as $$
  with a as (select id from public.athletes order by id limit 1),
  en as (insert into public.entries (event_id, athlete_id)
         select e.id, a.id from public.events e, a where e.slug = p_slug
         returning event_id, athlete_id)
  insert into public.results (event_id, athlete_id, rank) select event_id, athlete_id, 1 from en
$$;
grant execute on function pg_temp.next_of(text) to authenticated;
grant execute on function pg_temp.add(text, text, text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"30480000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

-- One next round: linked by itself, in any order of typing.
select pg_temp.add('t3048-h1', 'series');
select is(pg_temp.next_of('t3048-h1'), null, 'a heat alone leads nowhere');
select pg_temp.add('t3048-f', 'final');
select is(pg_temp.next_of('t3048-h1'), 't3048-f', 'a final added later takes the heat');
select pg_temp.add('t3048-s1', 'semi');
select is(pg_temp.next_of('t3048-h1'), 't3048-s1', 'a semi-final comes between the heat and the final');
select is(pg_temp.next_of('t3048-s1'), 't3048-f', 'the semi-final leads to the final');
select pg_temp.add('t3048-h2', 'series');
select is(pg_temp.next_of('t3048-h2'), 't3048-s1', 'a heat added later leads to the only semi-final');
select pg_temp.add('t3048-men', 'final', 'M');
select is(pg_temp.next_of('t3048-s1'), 't3048-f', 'the final of the men changes nothing for the women');

-- Two next rounds: the admin chooses.
select pg_temp.add('t3048-s2', 'semi');
select is(pg_temp.next_of('t3048-h1'), null, 'a second semi-final leaves the choice to the admin');
select is(pg_temp.next_of('t3048-s2'), 't3048-f', 'both semi-finals lead to the final');
select lives_ok($$select admin_set_next_round('t3048-h1', 't3048-s1')$$, 'the admin chooses');
select admin_set_next_round('t3048-h2', 't3048-s2');
select is(pg_temp.next_of('t3048-h2'), 't3048-s2', 'the choice is kept');
select pg_temp.add('t3048-s3', 'semi');
select is(pg_temp.next_of('t3048-h1'), 't3048-s1', 'a third semi-final keeps a choice made');
select throws_ok($$select admin_set_next_round('t3048-h1', 't3048-f')$$, '22023', null,
  'a heat does not skip the semi-finals');
select throws_ok($$select admin_set_next_round('t3048-s1', 't3048-men')$$, '22023', null,
  'a round does not lead to another race');
select throws_ok($$select admin_set_next_round('t3048-none', 't3048-f')$$, 'FT004', null,
  'an unknown event is refused');

-- A round deleted or changed.
select admin_delete_event('t3048-s3');
select admin_delete_event('t3048-s2');
select is(pg_temp.next_of('t3048-h2'), 't3048-s1', 'one semi-final left takes the heats again');
select admin_update_event('t3048-s1', 'quarter', now() + interval '3 days', now() + interval '3 days');
select is(pg_temp.next_of('t3048-s1'), 't3048-f', 'a round renamed is linked again');

-- Rights.
select set_config('request.jwt.claims',
  '{"sub":"30480000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_set_next_round('t3048-h1', 't3048-s1')$$, '42501', null,
  'a player cannot choose the next round');
reset role;
select ok(not has_function_privilege('anon', 'admin_set_next_round(text, text)', 'execute'),
  'a visitor cannot call it');

-- The final waits for every round before it.
select ok(not pg_temp.open('t3048-f'), 'a final waits for its rounds');
select pg_temp.run('t3048-s1');
select pg_temp.run('t3048-h1');
select ok(not pg_temp.open('t3048-f'), 'a forgotten heat keeps the final closed, its quarter-final run');
select pg_temp.run('t3048-h2');
select ok(pg_temp.open('t3048-f'), 'the final opens once every round has its result');
select ok(pg_temp.open('t3048-men'), 'the final of another race does not wait');

insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
select id, 't3048-' || r.slug, '100 m', 'F', now() + interval '3 days', now() + interval '3 days', r.round
from competitions, (values ('q2', 'quarter'), ('h3', 'series')) r(slug, round) where competitions.slug = 't3048';
select pg_temp.run('t3048-q2');
select is(pg_temp.next_of('t3048-h3'), null, 'the new heat has two quarter-finals to choose from');
select ok(not pg_temp.open('t3048-f'), 'a round leading nowhere yet keeps the final closed too');
select pg_temp.run('t3048-h3');
select ok(pg_temp.open('t3048-f'), 'and opens it once run');

select * from finish();
rollback;
