-- pgTAP: the Manager joker « Record perso » (#1250). On a starter of the player's match sheet with
-- a known personal best in the discipline they count in; the record is copied with the card, so a
-- later update of the athlete page changes nothing; once in the season; the scoring sheet carries
-- the record; the feed tells a record broken.
--   Matchdays: 1 c1 and 2 c2, both open, player 1 at home. Player 1's team: a1 (PR 11.02 in the
--   100 m), a2 (no PR), a3; player 2's: a4. Player 1 lines up a1 and a2 on c1. Player 3 is an admin.
-- Rolled back at the end.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('d0e30000-0000-0000-0000-000000000001', 'pb-one@example.test'),
  ('d0e30000-0000-0000-0000-000000000002', 'pb-two@example.test'),
  ('d0e30000-0000-0000-0000-000000000003', 'pb-three@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d0e30000-0000-0000-0000-000000000001', 'Record Une', now()),
  ('d0e30000-0000-0000-0000-000000000002', 'Record Deux', now()),
  ('d0e30000-0000-0000-0000-000000000003', 'Record Trois', now());
update profiles set is_admin = true where id = 'd0e30000-0000-0000-0000-000000000003';

create function pg_temp.competition(p_n int) returns uuid language sql immutable as $$
  select ('d0e30000-0000-0000-0000-0000000000c' || p_n)::uuid
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select 'd0e30000-0000-0000-0000-0000000000f1'::uuid
$$;
create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('d0e30000-0000-0000-0000-0000000000a' || p_n)::uuid
$$;
create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('d0e30000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
grant execute on function pg_temp.competition(int), pg_temp.league(), pg_temp.athlete(int),
  pg_temp.player(int) to authenticated, anon;

insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.competition(n), 'record-c' || n, 'Record Meeting ' || n, current_date + n + 2,
       current_date + n + 2
from generate_series(1, 2) as n;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.competition(n), 'record-e' || n, '100 m', 'F', now() + make_interval(days => n + 2),
       now() + make_interval(days => n + 2)
from generate_series(1, 2) as n;

insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(n), 'record-' || n, 'Sprinteuse ' || n, 'FRA', 'F'
from generate_series(1, 4) as n;
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.athlete(n), '100 m', true from generate_series(1, 4) as n;
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, source)
values (pg_temp.athlete(1), '100 m', 'pr', '11.02', 11.02, 'wikidata');

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at,
                             mercato_closed_at)
values (pg_temp.league(), 'Records', pg_temp.player(1), '{}',
        array[pg_temp.competition(1), pg_temp.competition(2)],
        now() - interval '3 days', now() - interval '1 day');
insert into manager_members (league_id, user_id) values
  (pg_temp.league(), pg_temp.player(1)),
  (pg_temp.league(), pg_temp.player(2));
insert into manager_rounds (league_id, round, ends_at) values (pg_temp.league(), 1, now());
insert into manager_awards (league_id, athlete_id, user_id, amount, round)
select pg_temp.league(), pg_temp.athlete(a), pg_temp.player(p), 10, 1
from (values (1, 1), (2, 1), (3, 1), (4, 2)) as t(a, p);
insert into manager_matchdays (league_id, round, competition_id, bonus) values
  (pg_temp.league(), 1, pg_temp.competition(1), false),
  (pg_temp.league(), 2, pg_temp.competition(2), false);
insert into manager_fixtures (league_id, round, home_id, away_id) values
  (pg_temp.league(), 1, pg_temp.player(1), pg_temp.player(2)),
  (pg_temp.league(), 2, pg_temp.player(1), pg_temp.player(2));
insert into manager_lineups (league_id, competition_id, user_id, athlete_ids) values
  (pg_temp.league(), pg_temp.competition(1), pg_temp.player(1),
   array[pg_temp.athlete(1), pg_temp.athlete(2)]),
  (pg_temp.league(), pg_temp.competition(2), pg_temp.player(1), array[pg_temp.athlete(1)]);

create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'd0e30000-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_player(int) to authenticated;

select ok(exists (select 1 from manager_league_jokers
                  where league_id = pg_temp.league() and kind = 'personal_best'),
  'a new Manager league receives « Record perso »');

set local role authenticated;
select pg_temp.as_player(1);

select is(manager_starter_records(pg_temp.league(), pg_temp.competition(1)),
  jsonb_build_array(
    jsonb_build_object('athlete_id', pg_temp.athlete(1), 'discipline', '100 m', 'mark', '11.02',
                       'value', 11.02, 'unit', 'time'),
    jsonb_build_object('athlete_id', pg_temp.athlete(2), 'discipline', '100 m', 'mark', null,
                       'value', null, 'unit', 'time')),
  'the player reads the personal best of each starter in their discipline, none when unknown');

select throws_ok(
  format('select play_manager_joker(%L, %L, %L, %L)', pg_temp.league(), pg_temp.competition(1),
         'personal_best', pg_temp.athlete(3)),
  'FT050', null, '« Record perso » aims at a starter of the match sheet');
select throws_ok(
  format('select play_manager_joker(%L, %L, %L, %L)', pg_temp.league(), pg_temp.competition(1),
         'personal_best', pg_temp.athlete(4)),
  'FT050', null, '…of the player''s own team');
select throws_ok(
  format('select play_manager_joker(%L, %L, %L, %L)', pg_temp.league(), pg_temp.competition(1),
         'personal_best', pg_temp.athlete(2)),
  'FT050', null, '…with a known personal best');
select lives_ok(
  format('select play_manager_joker(%L, %L, %L, %L)', pg_temp.league(), pg_temp.competition(1),
         'personal_best', pg_temp.athlete(1)),
  'a player plays « Record perso » on a starter with a known personal best');
select is((select array[discipline, record_mark, record_value::text] from manager_joker_plays
           where user_id = pg_temp.player(1) and competition_id = pg_temp.competition(1)),
  array['100 m', '11.02', '11.02'], '…and the record is copied with the card');
select throws_ok(
  format('select play_manager_joker(%L, %L, %L, %L)', pg_temp.league(), pg_temp.competition(2),
         'personal_best', pg_temp.athlete(1)),
  'FT045', null, '« Record perso » is played once in the season');
reset role;

-- The athlete page changes afterwards (a weekly Wikidata run, or the result itself).
update athlete_records set mark = '10.95', mark_value = 10.95
where athlete_id = pg_temp.athlete(1) and kind = 'pr';
select is((select record_value from manager_joker_plays
           where user_id = pg_temp.player(1) and competition_id = pg_temp.competition(1)),
  11.02, 'a later update of the athlete page leaves the record of the card as it was');

set local role authenticated;
select pg_temp.as_player(3);
select is(admin_manager_scoring_sheet('record-c1') #> '{participants}'
            -> 0 -> 'joker' -> 'record',
  jsonb_build_object('value', 11.02, 'unit', 'time'),
  'the scoring sheet carries the record of the card, with its unit');
reset role;

-- The scores of the matchday: player 1's starter beat the record (points doubled), player 2 not.
insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus,
                            predictions, jokers, joker_effects) values
  (pg_temp.league(), pg_temp.competition(1), pg_temp.player(1), true, 240, 120, 0, 0, 120,
   jsonb_build_array(jsonb_build_object('kind', 'personal_best', 'by', 'me',
                                        'athlete_id', pg_temp.athlete(1), 'points', 120))),
  (pg_temp.league(), pg_temp.competition(2), pg_temp.player(1), true, 100, 100, 0, 0, 0,
   jsonb_build_array(jsonb_build_object('kind', 'personal_best', 'by', 'me',
                                        'athlete_id', pg_temp.athlete(1), 'points', 0)));

set local role authenticated;
select pg_temp.as_player(2);
select is(jsonb_array_length(manager_feed(pg_temp.league()) -> 'records'), 1,
  'the feed tells a record broken by « Record perso », not a card without effect');
select is(manager_feed(pg_temp.league()) #>> '{records,0,athlete}', 'Sprinteuse 1',
  '…with the athlete who broke it');
reset role;

select * from finish();
rollback;
