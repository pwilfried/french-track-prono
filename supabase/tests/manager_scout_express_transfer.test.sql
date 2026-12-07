-- pgTAP: the Manager jokers « Scout » and « Transfert express » (#1249).
--   Scout: the opponent's lineup is read only with the card, put down on that head-to-head; once
--   down it stays; the opponent is told (family « Chambrage »).
--   Transfert express: once, after the mercato, never while a head-to-head runs; the budget, a
--   compliant team, a free athlete; the athlete let go leaves the open lineups and their cards.
--   Matchdays: 1 c1 (open, player 1 at home), 3 c3 (locked, not scored yet). Rules: 100 credits,
--   at least 2 sprinters. Player 1's team: a1 (paid 30), a2 (30), both sprinters, lined up on c1
--   with « Capitaine » on a1; player 2's: a3 (20). Free: a4 (sprinter, 30), a5 (sprinter, 80),
--   a6 (thrower, 10). Player 3 is not in the league.
-- Rolled back at the end.
begin;
select plan(22);

insert into auth.users (id, email) values
  ('d0e40000-0000-0000-0000-000000000001', 'scout-one@example.test'),
  ('d0e40000-0000-0000-0000-000000000002', 'scout-two@example.test'),
  ('d0e40000-0000-0000-0000-000000000003', 'scout-three@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d0e40000-0000-0000-0000-000000000001', 'Scout Une', now()),
  ('d0e40000-0000-0000-0000-000000000002', 'Scout Deux', now()),
  ('d0e40000-0000-0000-0000-000000000003', 'Scout Trois', now());

create function pg_temp.competition(p_n int) returns uuid language sql immutable as $$
  select ('d0e40000-0000-0000-0000-0000000000c' || p_n)::uuid
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select 'd0e40000-0000-0000-0000-0000000000f1'::uuid
$$;
create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('d0e40000-0000-0000-0000-0000000000a' || p_n)::uuid
$$;
create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('d0e40000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
grant execute on function pg_temp.competition(int), pg_temp.league(), pg_temp.athlete(int),
  pg_temp.player(int) to authenticated, anon;

insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.competition(n), 'scout-c' || n, 'Scout Meeting ' || n, current_date + 3,
       current_date + 3
from unnest(array[1, 3]) as n;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at) values
  (pg_temp.competition(1), 'scout-e1', '100 m', 'F', now() + interval '3 days',
   now() + interval '3 days'),
  (pg_temp.competition(3), 'scout-e3', '100 m', 'F', now() + interval '1 hour',
   now() - interval '1 hour');

insert into athletes (id, slug, name, country_code, gender, manager_price)
select pg_temp.athlete(n), 'scout-' || n, 'Scoutée ' || n, 'FRA', 'F', p
from (values (1, 30), (2, 30), (3, 20), (4, 30), (5, 80), (6, 10)) as t(n, p);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.athlete(n), case when n = 6 then 'Lancer du poids' else '100 m' end, true
from generate_series(1, 6) as n;

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at,
                             mercato_closed_at)
values (pg_temp.league(), 'Tribunes', pg_temp.player(1),
        '{"budget": 100, "minTeamSize": 2,
          "quotas": [{"family": "sprint", "min": 2, "minPerSex": 0, "maxPerSex": 5}]}',
        array[pg_temp.competition(1), pg_temp.competition(3)],
        now() - interval '3 days', now() - interval '1 day');
insert into manager_members (league_id, user_id) values
  (pg_temp.league(), pg_temp.player(1)),
  (pg_temp.league(), pg_temp.player(2));
insert into manager_rounds (league_id, round, ends_at) values (pg_temp.league(), 1, now());
insert into manager_awards (league_id, athlete_id, user_id, amount, round)
select pg_temp.league(), pg_temp.athlete(a), pg_temp.player(p), amount, 1
from (values (1, 1, 30), (2, 1, 30), (3, 2, 20)) as t(a, p, amount);
insert into manager_matchdays (league_id, round, competition_id, bonus) values
  (pg_temp.league(), 1, pg_temp.competition(1), false),
  (pg_temp.league(), 3, pg_temp.competition(3), false);
insert into manager_fixtures (league_id, round, home_id, away_id) values
  (pg_temp.league(), 1, pg_temp.player(1), pg_temp.player(2)),
  (pg_temp.league(), 3, pg_temp.player(1), pg_temp.player(2));
insert into manager_lineups (league_id, competition_id, user_id, athlete_ids) values
  (pg_temp.league(), pg_temp.competition(1), pg_temp.player(1),
   array[pg_temp.athlete(1), pg_temp.athlete(2)]);
insert into manager_joker_plays (league_id, user_id, competition_id, kind, athlete_id) values
  (pg_temp.league(), pg_temp.player(1), pg_temp.competition(1), 'captain', pg_temp.athlete(1));
-- Player 1 has a device, never quiet: the scout reaches them at any hour.
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
values ('https://push.example.test/scout-1', pg_temp.player(1), 'k', 'a');
insert into reminder_settings (user_id, quiet_from, quiet_to)
values (pg_temp.player(1), 0, 0);

create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'd0e40000-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_player(int) to authenticated;

select is((select array_agg(kind order by kind) from manager_league_jokers
           where league_id = pg_temp.league() and kind in ('scout', 'express_transfer')),
  array['express_transfer', 'scout'], 'a new Manager league receives « Scout » and « Transfert express »');

-- « Scout »
set local role authenticated;
select pg_temp.as_player(2);
select throws_ok(
  format('select manager_scout_report(%L, %L)', pg_temp.league(), pg_temp.competition(1)),
  'FT045', null, 'without « Scout », the opponent''s lineup cannot be read');
select is((select count(*)::int from manager_lineups where user_id = pg_temp.player(1)), 0,
  '…nor through the table');
select lives_ok(
  format('select play_manager_joker(%L, %L, %L)', pg_temp.league(), pg_temp.competition(1),
         'scout'),
  'a player puts « Scout » down on their head-to-head, before the lock');
select is(manager_scout_report(pg_temp.league(), pg_temp.competition(1)),
  jsonb_build_object(
    'starters', jsonb_build_array(
      jsonb_build_object('athlete_id', pg_temp.athlete(1), 'name', 'Scoutée 1', 'family', 'sprint'),
      jsonb_build_object('athlete_id', pg_temp.athlete(2), 'name', 'Scoutée 2', 'family', 'sprint')),
    'captain', true),
  '…and reads the opponent''s starters with their family, and that a captain is down');
select throws_ok(
  format('select play_manager_joker(%L, %L, %L, %L)', pg_temp.league(), pg_temp.competition(1),
         'false_start', pg_temp.athlete(1)),
  'FT057', null, '« Scout » down is not replaced by another card');
select throws_ok(
  format('select remove_manager_joker(%L, %L)', pg_temp.league(), pg_temp.competition(1)),
  'FT057', null, '…nor taken back');
select throws_ok(
  format('select play_manager_joker(%L, %L, %L, %L)', pg_temp.league(), pg_temp.competition(1),
         'scout', pg_temp.athlete(1)),
  'FT057', null, '…nor put down again');
select pg_temp.as_player(3);
select throws_ok(
  format('select manager_scout_report(%L, %L)', pg_temp.league(), pg_temp.competition(1)),
  '42501', null, 'someone outside the league reads nothing');
reset role;

select is((select payload ->> 'pseudo' from private.reminder_due()
           where user_id = pg_temp.player(1) and kind = 'scout'),
  'Scout Deux', 'the opponent is told at once who scouted them');
update reminder_settings set trash_talk = false where user_id = pg_temp.player(1);
select is((select count(*)::int from private.reminder_due()
           where user_id = pg_temp.player(1) and kind = 'scout'),
  0, '…unless « Chambrage » is off');

-- « Transfert express »
set local role authenticated;
select pg_temp.as_player(1);
select throws_ok(
  format('select sign_manager_express_transfer(%L, %L, %L)', pg_temp.league(), pg_temp.athlete(1),
         pg_temp.athlete(4)),
  'FT058', null, 'no transfer while a head-to-head runs (locked, not scored)');
reset role;
insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus,
                            predictions)
values (pg_temp.league(), pg_temp.competition(3), pg_temp.player(1), false, 0, 0, 0, 0);

set local role authenticated;
select pg_temp.as_player(1);
select is((manager_express_transfer_state(pg_temp.league()) ->> 'open')::boolean, true,
  'once the head-to-head is scored, the transfer is open');
select throws_ok(
  format('select sign_manager_express_transfer(%L, %L, %L)', pg_temp.league(), pg_temp.athlete(1),
         pg_temp.athlete(5)),
  'FT059', null, 'a transfer over the budget is refused');
select throws_ok(
  format('select sign_manager_express_transfer(%L, %L, %L)', pg_temp.league(), pg_temp.athlete(1),
         pg_temp.athlete(3)),
  'FT060', null, 'an athlete already taken is refused');
select throws_ok(
  format('select sign_manager_express_transfer(%L, %L, %L)', pg_temp.league(), pg_temp.athlete(1),
         pg_temp.athlete(6)),
  'FT053', null, 'a transfer that breaks the composition of a family is refused');
select throws_ok(
  format('select sign_manager_express_transfer(%L, %L, %L)', pg_temp.league(), pg_temp.athlete(3),
         pg_temp.athlete(4)),
  'FT050', null, 'the athlete let go must be of the team');
select lives_ok(
  format('select sign_manager_express_transfer(%L, %L, %L)', pg_temp.league(), pg_temp.athlete(1),
         pg_temp.athlete(4)),
  'a player swaps an athlete of their team for a free one');
select is((select array_agg(athlete_id::text || ':' || amount order by athlete_id)
           from manager_awards where league_id = pg_temp.league() and user_id = pg_temp.player(1)),
  array[pg_temp.athlete(2)::text || ':30', pg_temp.athlete(4)::text || ':30'],
  '…paying the price of the athlete signed, the one let go given back');
select is((select athlete_ids from manager_lineups
           where user_id = pg_temp.player(1) and competition_id = pg_temp.competition(1)),
  array[pg_temp.athlete(2)],
  '…and the athlete let go leaves the open lineup');
select is((select count(*)::int from manager_joker_plays
           where user_id = pg_temp.player(1) and kind = 'captain'),
  0, '…the card aimed at them going back to the hand');
select throws_ok(
  format('select sign_manager_express_transfer(%L, %L, %L)', pg_temp.league(), pg_temp.athlete(2),
         pg_temp.athlete(5)),
  'FT045', null, 'a second transfer in the season is refused');
reset role;

select * from finish();
rollback;
