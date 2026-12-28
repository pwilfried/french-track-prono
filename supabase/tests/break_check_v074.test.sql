-- pgTAP: the attacks of the v0.74 break check that the database pushes back (#2589): dressing up
-- with what is not won, dressing someone else, values out of the game, the same save sent twice, and
-- what an outfit could tell. player_outfit, outfit_reads and new_animals play the plain cases; here,
-- the ways around them. The size of player_details.seen_animals is played in new_animals (#2824).
-- Rolled back at the end.
begin;
select plan(48);

create function pg_temp.player(n int) returns uuid language sql as
$$ select ('2589a000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.as_player(n int) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', pg_temp.player(n),
     'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.worn(n int) returns jsonb language sql as
$$ select outfit from profiles where id = pg_temp.player(n) $$;
grant execute on function pg_temp.player(int) to authenticated, anon;
grant execute on function pg_temp.as_player(int), pg_temp.worn(int) to authenticated;

-- 1 attacks, 2 won the bear and the laurel, 3 did too and is blocked, 4 has no profile yet.
insert into auth.users (id, email)
select pg_temp.player(n), 'tenue-attaque-' || n || '@example.test' from generate_series(1, 4) n;
insert into profiles (id, pseudo, age_confirmed_at, bib_number, bib_color, singlet_pattern,
                      pattern_color)
select pg_temp.player(n), 'Tenue Attaque ' || n, now(), n, 'blue', 'band', 'gold'
from generate_series(1, 3) n;
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('2589c000-0000-0000-0000-000000000001', 'outfit-attacks', 'Meeting Tenue', '2036-06-01', '2036-06-02');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('2589e000-0000-0000-0000-000000000001', '2589c000-0000-0000-0000-000000000001',
   'outfit-attacks-javelin', 'Javelot', 'F', '2036-06-01 18:00+00', '2036-06-01 18:00+00');
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select pg_temp.player(n), '2589c000-0000-0000-0000-000000000001', e, s, 5, 'test'
from (values (1, null::uuid, 'manual'),
             (2, '2589e000-0000-0000-0000-000000000001', 'prediction'),
             (3, '2589e000-0000-0000-0000-000000000001', 'prediction')) t (n, e, s);
insert into trophies (user_id, season, kind, metal, league_id, league_name, animal)
select pg_temp.player(n), 2036, 'league', 'gold', gen_random_uuid(), 'Ligue Tenue', 'ours'
from generate_series(2, 3) n;
-- A private league of 2 and 3, each with a moment and a reaction.
insert into leagues (id, name, owner_id) values
  ('2589b000-0000-0000-0000-000000000001', 'Ligue Tenue', pg_temp.player(2));
insert into league_memberships (league_id, user_id)
select '2589b000-0000-0000-0000-000000000001', pg_temp.player(n) from generate_series(2, 3) n
on conflict do nothing;
insert into league_moments (league_id, key, kind, user_id)
select '2589b000-0000-0000-0000-000000000001', 'outfit-attack-' || n, 'perfect_podium', pg_temp.player(n)
from generate_series(2, 3) n;
insert into moment_reactions (league_id, moment_key, user_id, kind, code)
select '2589b000-0000-0000-0000-000000000001', 'outfit-attack-2', pg_temp.player(n), 'emoji', 'clap'
from generate_series(2, 3) n;
update profiles set blocked_at = now() where id = pg_temp.player(3);

set local role authenticated;

-- 1. What is not won -------------------------------------------------------------------------------
select pg_temp.as_player(1);
select is((select animals from my_outfit_unlocks()), array['lievre'],
  'points given outside a final win no animal');
select throws_ok(
  $$insert into profiles (id, pseudo, age_confirmed_at, animal)
    values (pg_temp.player(1), 'Tenue Attaque 1', now(), 'ours')
    on conflict (id) do update set animal = excluded.animal$$,
  'FT140', null, 'an upsert is checked as an update is');
select throws_ok(
  $$update profiles set bib_number = 77, accessory = 'glasses', animal = 'ours'
    where id = pg_temp.player(1)$$,
  'FT140', null, 'an animal hidden among allowed changes is refused');
select is(pg_temp.worn(1) ->> 'number', '1', 'and the allowed changes sent with it are not saved');
select lives_ok($$select mark_my_animals_seen(array['ours'])$$, 'marking an animal as seen is allowed');
select throws_ok($$update profiles set animal = 'ours' where id = pg_temp.player(1)$$,
  'FT140', null, 'and does not win it');
select throws_ok($$insert into disciplines (name, family, unit) values ('Course au laurier', 'throws', 's')$$,
  '42501', null, 'a player cannot bend the families behind the animals');

-- 2. Someone else's outfit -------------------------------------------------------------------------
select throws_ok(
  $$insert into profiles (id, pseudo, age_confirmed_at)
    values (pg_temp.player(2), 'Tenue Espion', now())
    on conflict (id) do update set accessory = 'glasses'$$,
  '42501', null, 'an upsert on another player is refused, with nothing to win in it');
select lives_ok($$update profiles set accessory = 'headband'$$, 'an update without a filter runs');
select is((select array_agg(outfit ->> 'accessory' order by bib_number) from profiles
           where pseudo like 'Tenue Attaque %'), array['headband', 'none', 'none'],
  'and dresses its own player only');
select is_empty($$select 1 from player_details where profile_id <> auth.uid()$$,
  'nobody reads which animals another player was told about');
select throws_ok($$insert into player_details (profile_id, seen_animals)
                   values (pg_temp.player(2), '{ours}')$$,
  '42501', null, 'nor hides the celebration of another');
select throws_ok(
  format($$insert into profiles (id, pseudo, age_confirmed_at, animal)
           values (pg_temp.player(3), 'Tenue Espion', now(), %L)$$, animal),
  '42501', 'only the player can wear this part of the outfit',
  format('the refusal tells neither that a player is blocked nor what they won (%s)', animal))
from (values ('ours'), ('chat')) t (animal);

-- 3. Values out of the game ------------------------------------------------------------------------
select throws_ok(
  format('update profiles set bib_number = %s where id = pg_temp.player(1)', value), code, null,
  format('the number %s is refused', value))
from (values ('-1', '23514'), ('1000', '23514'), ('99999', '22003'), ('null', '23502')) t (value, code);
select throws_ok(
  format('update profiles set animal = %L where id = pg_temp.player(1)', value), 'FT140', null,
  format('the animal « %s » is refused', value))
from (values (''), ('LIEVRE'), ('lievre ')) t (value);
select throws_ok(
  format('update profiles set %I = %L where id = pg_temp.player(1)', part, ''), '23514', null,
  format('an empty %s is refused', part))
from (values ('singlet_pattern'), ('bib_color'), ('pattern_color'), ('accessory')) t (part);
select throws_ok(
  $$update profiles set accessory = repeat('laurel', 100000) where id = pg_temp.player(1)$$,
  '23514', null, 'a very long accessory is refused');
select throws_ok($$select mark_my_animals_seen(array[null]::text[])$$, '23514', null,
  'an empty name is no animal seen');
select lives_ok($$select mark_my_animals_seen(null)$$, 'no list at all marks nothing');
select is((select seen_animals from player_details where profile_id = pg_temp.player(1)),
  array['ours'], 'and what was seen stays');

-- 4. Twice -----------------------------------------------------------------------------------------
select pg_temp.as_player(2);
select lives_ok(
  $$update profiles set animal = 'ours', accessory = 'laurel', bib_number = 0
    where id = pg_temp.player(2)$$,
  format('what is won is worn (sent %s)', n))
from (values ('once'), ('twice')) t (n);
select is(pg_temp.worn(2),
  '{"animal": "ours", "pattern": "band", "color": "blue", "patternColor": "gold", "number": 0,
    "accessory": "laurel"}'::jsonb, 'the second save changes nothing, and 0 is a number');
-- Another tab, opened before, sends the colours only: the rest stays.
select lives_ok($$update profiles set bib_color = 'red' where id = pg_temp.player(2)$$,
  'a part saved from another tab');
select is(pg_temp.worn(2) ->> 'animal', 'ours', 'does not undress the player');

-- The league is computed again and the gold goes to someone else.
reset role;
delete from trophies where user_id = pg_temp.player(2);
set local role authenticated;
select lives_ok($$update profiles set bib_number = 8 where id = pg_temp.player(2)$$,
  'a laurel worn stays when its trophy goes');
select lives_ok($$update profiles set accessory = 'none' where id = pg_temp.player(2)$$,
  'it can be taken off');
select throws_ok($$update profiles set accessory = 'laurel' where id = pg_temp.player(2)$$,
  'FT140', null, 'and not put back');

-- 5. What an outfit tells --------------------------------------------------------------------------
select results_eq(
  $$select pseudo, outfit ->> 'animal' from league_feed('2589b000-0000-0000-0000-000000000001')$$,
  $$values ('Tenue Attaque 2', 'ours')$$, 'a member sees the outfits of the feed, not a blocked one');
select results_eq(
  $$select pseudo, outfit ->> 'animal'
    from league_feed_reactions('2589b000-0000-0000-0000-000000000001')$$,
  $$values ('Tenue Attaque 2', 'ours')$$, 'nor the blocked one of a reaction');
select pg_temp.as_player(1);
select is_empty($$select * from league_feed('2589b000-0000-0000-0000-000000000001')$$,
  'a stranger to a private league sees no outfit of its feed');
select is_empty($$select * from league_feed_reactions('2589b000-0000-0000-0000-000000000001')$$,
  'nor of its reactions');
select throws_ok(
  $$select * from national_team_ranking('outfit-attacks', '2589b000-0000-0000-0000-000000000001')$$,
  '42501', null, 'nor of its national team ranking');
select is(
  (select array_agg(distinct keys) from profiles p,
     lateral (select string_agg(k, ',' order by k) as keys from jsonb_object_keys(p.outfit) k) o),
  array['accessory,animal,color,number,pattern,patternColor'],
  'an outfit holds its six parts and nothing else, blocked or not');
-- The bear was won by 3, who never chose it: the outfit does not say so.
select is(pg_temp.worn(3) ->> 'animal', 'lievre', 'an animal won and not worn stays a secret of the outfit');

-- 6. Without being signed in -----------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select lives_ok($$update profiles set accessory = 'glasses'$$, 'a visitor dresses nobody');
select throws_ok($$insert into profiles (id, pseudo, age_confirmed_at)
                   values (pg_temp.player(4), 'Tenue Fantôme', now())$$,
  '42501', null, 'nor signs up without a session');
select throws_ok($$select mark_my_animals_seen(array['ours'])$$, '42501', null,
  'nor marks an animal as seen');
reset role;
select is((select count(*) from profiles where pseudo like 'Tenue Attaque %' and accessory = 'glasses'),
  0::bigint, 'the visitor''s update changed no outfit');

select * from finish();
rollback;
