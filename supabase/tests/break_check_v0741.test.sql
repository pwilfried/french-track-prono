-- pgTAP: the attacks of the v0.74.1 break check that the database pushes back (#2825). The fix under
-- attack: player_details.seen_animals keeps each animal once, whatever writes it (#2824).
-- new_animals plays a long list in a plain insert, a plain update, and a mark after it; here, the
-- other ways to write the list, and what they could do to the announcement of an animal: still
-- made, and made once.
-- Rolled back at the end.
begin;
select plan(28);

create function pg_temp.player(n int) returns uuid language sql as
$$ select ('28250000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.as_player(n int) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', pg_temp.player(n),
     'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
-- A point of player 1 in the final n.
create function pg_temp.score(n int) returns void language sql as
$$ insert into score_events (user_id, competition_id, event_id, source, points, reason)
   values (pg_temp.player(1), '2825c000-0000-0000-0000-000000000001',
           ('2825e000-0000-0000-0000-00000000000' || n)::uuid, 'prediction', 3, 'test') $$;
-- What the signed-in player was told about, as stored: an animal kept twice shows twice.
create function pg_temp.seen() returns text language sql as
$$ select (select string_agg(a, ',' order by a) from unnest(seen_animals) a) from player_details $$;
create function pg_temp.announced() returns text language sql as
$$ select string_agg(animal, ',' order by animal) from my_new_animals() $$;
grant execute on function pg_temp.player(int), pg_temp.as_player(int), pg_temp.seen(),
  pg_temp.announced() to authenticated;

insert into auth.users (id, email)
select pg_temp.player(n), 'seen-attack-' || n || '@example.test' from generate_series(1, 2) n;
insert into profiles (id, pseudo, age_confirmed_at)
select pg_temp.player(n), 'Seen Attaque ' || n, now() from generate_series(1, 2) n;
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('2825c000-0000-0000-0000-000000000001', 'seen-attacks', 'Seen attacks', '2036-06-01', '2036-06-02');
-- Finals 1 and 2 give the bear, 3 the kangaroo, 4 the cat.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select ('2825e000-0000-0000-0000-00000000000' || n)::uuid, '2825c000-0000-0000-0000-000000000001',
       'seen-attacks-' || n, discipline, 'F',
       '2036-06-01 10:00+00'::timestamptz + n * interval '1 hour', '2036-06-01 10:00+00'
from unnest(array['Javelot', 'Javelot', 'Triple saut', 'Saut à la perche'])
  with ordinality as t (discipline, n);
select pg_temp.score(1);
select pg_temp.score(3);

set local role authenticated;
select pg_temp.as_player(1);
select is(pg_temp.announced(), 'kangourou,ours', 'two animals are to be announced');

-- 1. The ways to write the list --------------------------------------------------------------------
-- The upsert of the API (on conflict do update), for a player without a row, then with one.
select lives_ok(
  $$insert into player_details (profile_id, seen_animals)
    values (pg_temp.player(1), array_fill('ours'::text, array[1000]))
    on conflict (profile_id) do update set seen_animals = excluded.seen_animals$$,
  format('an upsert of a long list is taken (%s row)', n))
from (values ('no'), ('one')) t (n);
select is(pg_temp.seen(), 'ours', 'and keeps the animal once');
select is(pg_temp.announced(), 'kangourou', 'the other animal is still announced');
select lives_ok(
  $$insert into player_details as d (profile_id, seen_animals) values (pg_temp.player(1), '{ours}')
    on conflict (profile_id) do update set seen_animals = d.seen_animals || d.seen_animals
      || excluded.seen_animals$$, 'an upsert that adds the list to itself is taken');
select is(pg_temp.seen(), 'ours', 'and adds nothing');
select lives_ok($$select mark_my_animals_seen(array_fill('ours'::text, array[100000]))$$,
  'a very long list is marked');
select is(pg_temp.seen(), 'ours', 'and counts for one animal');
select lives_ok($$select mark_my_animals_seen(array_fill('ours'::text, array[50, 50]))$$,
  'a list of lists is marked');
select lives_ok($$update player_details set seen_animals = array_fill('ours'::text, array[50, 50])$$,
  'and written directly');
select is((select seen_animals from player_details), array['ours'], 'it is kept as one plain list');

-- What is not an animal of the game does not pass hidden in a long list, and erases nothing.
select throws_ok(
  format($$update player_details set seen_animals = array_fill('ours'::text, array[1000]) || %L::text[]$$,
         value), '23514', null, format('%s at the end of a long list is refused', value))
from (values ('{licorne}'), ('{OURS}'), ('{"ours "}'), ('{NULL}')) t (value);
select is(pg_temp.seen(), 'ours', 'a refused list leaves the one before');

-- 2. The announcement, still made and made once ----------------------------------------------------
-- The other settings of the same row (disciplines, reminder, ranking of a family) go through the
-- same trigger: they do not make an animal new again.
select lives_ok(
  $$insert into player_details (profile_id, sex, disciplines)
    values (pg_temp.player(1), 'F', array['Javelot', 'Javelot'])
    on conflict (profile_id) do update set sex = excluded.sex, disciplines = excluded.disciplines$$,
  'the disciplines are saved');
update player_details set family_ranking = true, reminder_hidden_until = now();
select is(pg_temp.announced(), 'kangourou', 'which announces no animal again, and hides none');

-- The points of a final taken away and given again, then a second final of the same family.
reset role;
delete from score_events where user_id = pg_temp.player(1);
select pg_temp.score(n) from generate_series(1, 3) n;
set local role authenticated;
select is(pg_temp.announced(), 'kangourou', 'an animal won again is not announced again');

select mark_my_animals_seen(array['kangourou']);
select is(pg_temp.announced(), null, 'both seen, nothing is announced');
reset role;
select pg_temp.score(4);
set local role authenticated;
select is(pg_temp.announced(), 'chat', 'an animal won after all these writes is announced');
select mark_my_animals_seen(array['chat']) from generate_series(1, 2);
select is(pg_temp.announced(), null, 'once');
select is(pg_temp.seen(), 'chat,kangourou,ours', 'and the list holds the three animals');

-- 3. The list of someone else ----------------------------------------------------------------------
select pg_temp.as_player(2);
update player_details set seen_animals = '{}' where profile_id = pg_temp.player(1);
delete from player_details where profile_id = pg_temp.player(1);
select throws_ok(
  $$insert into player_details (profile_id, seen_animals) values (pg_temp.player(1), '{}')
    on conflict (profile_id) do update set seen_animals = excluded.seen_animals$$,
  '42501', null, 'an upsert does not reach the list of another player');
select mark_my_animals_seen(array['ours']);
select throws_ok($$update player_details set profile_id = pg_temp.player(1)$$,
  '42501', null, 'a player does not give their list to another');
select pg_temp.as_player(1);
select is(pg_temp.seen(), 'chat,kangourou,ours', 'the list attacked did not change');
select is(pg_temp.announced(), null, 'and announces nothing again');

select * from finish();
rollback;
