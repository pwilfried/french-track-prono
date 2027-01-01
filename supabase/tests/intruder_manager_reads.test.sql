-- pgTAP: issue #2362 (v0.78 attack tests, « Intrus : lire ce qui doit rester caché »). What a
-- Manager league must hide from a player replaced in the middle of the season, a player who left
-- before the mercato and a stranger, read straight on the database: every table, then every
-- function. The participants who stayed read it all, so a zero is a refusal. Also what an opponent
-- still in the league must not read: bids, drafts, line-ups, and a card before the lock.
--   Players: 1 creator, 2 replaced by 4, 3 participant, 5 left league B, 6 stranger.
--   League A: mercato open, one round closed and one running; matchdays c1 (over) and c2 (to come).
--   League B: before its mercato.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(20);

create function pg_temp.id(p_n int) returns uuid language sql immutable as $$
  select ('23630000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid
$$;
create function pg_temp.act(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.id(int), pg_temp.act(int) to authenticated;

insert into auth.users (id, email)
select pg_temp.id(n), 'intruder-manager' || n || '@example.test' from generate_series(1, 6) n;
insert into profiles (id, pseudo, age_confirmed_at)
select pg_temp.id(n), 'Mercato Intrus ' || n, now() from generate_series(1, 6) n;
insert into competitions (id, slug, name, starts_on, ends_on) values
  (pg_temp.id(21), 'intruder-manager-1', 'Intrus Meeting 1',
   (now() at time zone 'Europe/Paris')::date - 1, (now() at time zone 'Europe/Paris')::date - 1),
  (pg_temp.id(22), 'intruder-manager-2', 'Intrus Meeting 2',
   (now() at time zone 'Europe/Paris')::date + 20, (now() at time zone 'Europe/Paris')::date + 20);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.id(40 + n), 'intruder-manager-athlete-' || n, 'Athlète Intrus ' || n, 'FRA', 'M'
from generate_series(1, 4) n;

insert into manager_leagues (id, name, owner_id, rules, competition_ids) values
  (pg_temp.id(71), 'Mercato Intrus A', pg_temp.id(1), '{}', array[pg_temp.id(21), pg_temp.id(22)]),
  (pg_temp.id(72), 'Mercato Intrus B', pg_temp.id(1), '{}', array[pg_temp.id(21), pg_temp.id(22)]);
insert into manager_members (league_id, user_id) values
  (pg_temp.id(71), pg_temp.id(1)), (pg_temp.id(71), pg_temp.id(2)), (pg_temp.id(71), pg_temp.id(3)),
  (pg_temp.id(72), pg_temp.id(1)), (pg_temp.id(72), pg_temp.id(5));
insert into manager_rounds (league_id, round, ends_at)
values (pg_temp.id(71), 1, now() - interval '1 day');
insert into manager_round_bids (league_id, round, user_id, athlete_id, amount, bid_at, won)
values (pg_temp.id(71), 1, pg_temp.id(2), pg_temp.id(41), 10, now() - interval '2 days', true);
insert into manager_awards (league_id, athlete_id, user_id, amount, round) values
  (pg_temp.id(71), pg_temp.id(41), pg_temp.id(2), 10, 1),
  (pg_temp.id(71), pg_temp.id(42), pg_temp.id(1), 12, 1);
insert into manager_round_done (league_id, round, user_id)
values (pg_temp.id(71), 2, pg_temp.id(1));
insert into manager_bids (league_id, user_id, athlete_id, amount)
values (pg_temp.id(71), pg_temp.id(1), pg_temp.id(43), 33);
insert into manager_drafts (league_id, user_id, athlete_id, amount)
values (pg_temp.id(71), pg_temp.id(1), pg_temp.id(44), 22);
insert into manager_matchdays (league_id, round, competition_id, bonus) values
  (pg_temp.id(71), 1, pg_temp.id(21), false), (pg_temp.id(71), 2, pg_temp.id(22), false);
insert into manager_fixtures (league_id, round, home_id, away_id) values
  (pg_temp.id(71), 1, pg_temp.id(2), pg_temp.id(1)), (pg_temp.id(71), 2, pg_temp.id(3), pg_temp.id(1));
insert into manager_league_jokers (league_id, kind)
select l, k from unnest(array[pg_temp.id(71), pg_temp.id(72)]) l, unnest(array['coaching', 'captain']) k
on conflict do nothing;
-- The creator's secrets on the matchday to come, and what the matchday over left. The rules of a
-- line-up, a card or a transfer are tested elsewhere: here only who reads the rows.
set local session_replication_role = replica;
insert into manager_lineups (league_id, competition_id, user_id, athlete_ids) values
  (pg_temp.id(71), pg_temp.id(21), pg_temp.id(1), array[pg_temp.id(42)]),
  (pg_temp.id(71), pg_temp.id(22), pg_temp.id(1), array[pg_temp.id(42)]);
insert into manager_lineup_entries (league_id, competition_id, user_id, athlete_id, role, slot,
                                    discipline)
values (pg_temp.id(71), pg_temp.id(22), pg_temp.id(1), pg_temp.id(42), 'starter', 1, '200 m');
insert into manager_joker_plays (league_id, user_id, competition_id, kind)
values (pg_temp.id(71), pg_temp.id(1), pg_temp.id(22), 'coaching');
insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus,
                            predictions)
values (pg_temp.id(71), pg_temp.id(21), pg_temp.id(1), true, 20, 20, 0, 0);
insert into manager_express_transfers (league_id, user_id, out_id, in_id, out_amount, in_amount)
values (pg_temp.id(71), pg_temp.id(1), pg_temp.id(42), pg_temp.id(44), 5, 5);
insert into manager_moments (league_id, key, kind, user_id)
values (pg_temp.id(71), 'intruder-moment', 'badge', pg_temp.id(1));
set local session_replication_role = origin;
update manager_leagues set mercato_opened_at = now() - interval '5 days' where id = pg_temp.id(71);

-- Player 2 hands the team over to player 4; player 5 leaves league B.
set local role authenticated;
select pg_temp.act(2);
select invite_manager_replacement(pg_temp.id(71), pg_temp.id(2), 'Mercato Intrus 4');
select pg_temp.act(4);
select answer_manager_replacement((select id from my_manager_replacement_invitations()), true);
select pg_temp.act(5);
select leave_manager_league(pg_temp.id(72));
reset role;
-- The record of a season over: written after the replacement, which a finished season refuses.
insert into manager_honours (league_id, standings, duels, players)
values (pg_temp.id(71), '[]', '[]', '[]');

-- The tables of a league where the caller reads at least one row. Every Manager table with a
-- league, so a table added later is attacked too; one closed to players counts as unread.
create function pg_temp.tables_read(p_league uuid) returns text language plpgsql as $$
declare
  v_table text;
  v_found boolean;
  v_read text[] := '{}';
begin
  for v_table in
    select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
      and c.relname like 'manager%' and not a.attisdropped
      and a.attname = case c.relname when 'manager_leagues' then 'id' else 'league_id' end
    order by c.relname
  loop
    begin
      execute format('select exists (select 1 from %I where %I = $1)', v_table,
        case v_table when 'manager_leagues' then 'id' else 'league_id' end)
      into v_found using p_league;
      if v_found then v_read := v_read || v_table; end if;
    exception when insufficient_privilege then null;
    end;
  end loop;
  return array_to_string(v_read, ' ');
end $$;
-- The functions of a league that answer the caller something: neither refused nor empty.
create function pg_temp.functions_read(p_league uuid) returns text language plpgsql as $$
declare
  v_call text;
  v_rows int;
  v_read text[] := '{}';
begin
  foreach v_call in array array[
    'manager_bid_rounds($1)', 'list_manager_league_competitions($1)', 'my_manager_lineups($1)',
    'manager_takeovers($1)', 'manager_round_progress($1)', 'manager_replaceable($1)',
    'manager_express_transfer_state($1)', 'manager_duel_lineups($1, $2)',
    'manager_duel_lineups($1, $3)', 'manager_joker_duel($1, $3)', 'manager_starter_records($1, $2)',
    'my_manager_sheet($1, $2)', 'my_manager_score($1, $2)', 'manager_league_new_jokers($1)']
  loop
    begin
      execute 'select count(*) from ' || v_call || ' x where not (x is null)'
      into v_rows using p_league, pg_temp.id(21), pg_temp.id(22);
      if v_rows > 0 then v_read := v_read || v_call; end if;
    exception when insufficient_privilege then null;
    end;
  end loop;
  -- The feed answers the same empty lists for a league the caller does not read.
  if jsonb_path_exists(manager_feed(p_league), '$.*[*]') then
    v_read := v_read || 'manager_feed($1)'::text;
  end if;
  return array_to_string(v_read, ' ');
end $$;
grant execute on function pg_temp.tables_read(uuid), pg_temp.functions_read(uuid) to authenticated;

set local role authenticated;

-- 1-3: the control. The creator reads every table and every function, so the blanks below are refusals.
select pg_temp.act(1);
select is(pg_temp.tables_read(pg_temp.id(71)),
  'manager_awards manager_bids manager_drafts manager_express_transfers manager_fixtures '
  || 'manager_honours manager_joker_plays manager_league_jokers manager_leagues '
  || 'manager_lineup_entries manager_lineups manager_matchdays manager_members manager_moments '
  || 'manager_round_bids manager_round_done manager_rounds manager_scores',
  'the creator reads every table of the league');
select is(pg_temp.functions_read(pg_temp.id(71)),
  'manager_bid_rounds($1) list_manager_league_competitions($1) my_manager_lineups($1) '
  || 'manager_takeovers($1) manager_round_progress($1) manager_replaceable($1) '
  || 'manager_express_transfer_state($1) manager_duel_lineups($1, $2) manager_duel_lineups($1, $3) '
  || 'manager_joker_duel($1, $3) manager_starter_records($1, $2) my_manager_sheet($1, $2) '
  || 'my_manager_score($1, $2) manager_league_new_jokers($1) manager_feed($1)',
  'the creator reads the league by every function');
select is(pg_temp.tables_read(pg_temp.id(72)), 'manager_league_jokers manager_leagues manager_members',
  'the creator reads the league before its mercato');

-- 4-9: the player replaced keeps nothing of the league, the player who left neither.
select pg_temp.act(2);
select is(pg_temp.tables_read(pg_temp.id(71)), '', 'a player replaced reads no table of the league');
select is(pg_temp.functions_read(pg_temp.id(71)), '', 'nor anything by its functions');
select is((select count(*)::int from my_manager_replacement_notices()), 0,
  'nor the pseudo of who took the team, once it is done');
select pg_temp.act(5);
select is(pg_temp.tables_read(pg_temp.id(72)), '', 'a player who left reads no table of the league');
select is(pg_temp.functions_read(pg_temp.id(72)), '', 'nor anything by its functions');
select is(pg_temp.tables_read(pg_temp.id(71)), '', 'nor any other league of the same creator');

-- 10-14: the stranger, with the address of the league typed by hand.
select pg_temp.act(6);
select is(pg_temp.tables_read(pg_temp.id(71)), '', 'a stranger reads no table of the league');
select is(pg_temp.functions_read(pg_temp.id(71)), '', 'nor anything by its functions');
select throws_ok($$select join_public_manager_league(pg_temp.id(72))$$, 'P0002',
  'unknown public league', 'a private league is not joined by its address');
select throws_ok($$select join_public_manager_league(pg_temp.id(99))$$, 'P0002',
  'unknown public league', 'and answers like a league that does not exist');
select is((select count(*)::int from list_public_manager_leagues()
           where league_id in (pg_temp.id(71), pg_temp.id(72))), 0,
  'nor is it in the list of public leagues');

-- 15-19: an opponent of the same league, before the lock of the matchday to come.
select pg_temp.act(3);
select is((select count(*)::int from manager_bids) + (select count(*)::int from manager_drafts), 0,
  'an opponent reads no bid nor draft of the round running');
select is((select count(*)::int from manager_lineups)
          + (select count(*)::int from manager_lineup_entries), 0,
  'an opponent reads no line-up in the tables');
select is(manager_duel_lineups(pg_temp.id(71), pg_temp.id(22)),
  '{"locked": false, "lineups": []}'::jsonb, 'nor by the head-to-head before the lock');
select is((select count(*)::int from manager_joker_plays), 0, 'nor the card played before the lock');
select throws_ok($$select manager_scout_report(pg_temp.id(71), pg_temp.id(22))$$, 'FT045', null,
  'nor the scout report without playing the card');

-- 20: a visitor, without an account.
reset role;
grant execute on function pg_temp.id(int), pg_temp.tables_read(uuid) to anon;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select is(pg_temp.tables_read(pg_temp.id(71)), '', 'a visitor reads no table of the league');

select * from finish();
rollback;
