-- pgTAP: a draft of a whole team is validated at once (#2821), and a bid and a draft line accept
-- exactly the athletes of the catalogue (private.manager_catalogue_athletes).
-- Validating 16 athletes used to compute the participation of every athlete 16 times, and timed out
-- in pre-production: the test counts the reads of the race history, not the seconds.
-- Rolled back at the end.
begin;
select plan(21);

-- Only the athletes of this test are in the catalogue.
update athletes set manager_price = null where manager_price is not null;

create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('e2821000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('e2821000-0000-0000-0000-000000000a' || lpad(p_n::text, 2, '0'))::uuid
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select 'e2821000-0000-0000-0000-0000000000f1'::uuid
$$;
grant execute on function pg_temp.player(int), pg_temp.athlete(int), pg_temp.league()
  to authenticated;

insert into auth.users (id, email)
select pg_temp.player(n), 'full-draft-' || n || '@example.test' from generate_series(1, 2) n;
insert into profiles (id, pseudo, age_confirmed_at)
select pg_temp.player(n), 'Equipe Pleine ' || n, now() from generate_series(1, 2) n;

-- Athletes 1 to 30: the largest team the default quotas allow (5 women and 5 men in each of
-- sprint, distance and field); the first 16 are a team of the minimum size.
insert into athletes (id, slug, name, country_code, gender, manager_price)
select pg_temp.athlete(n), 'full-draft-' || n, 'Équipe Athlète ' || n, 'FRA',
       case when n % 2 = 0 then 'F' else 'M' end, 10
from generate_series(1, 30) n;
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.athlete(n), (array['100 m', '1500 m', 'Saut en longueur'])[1 + (n - 1) / 2 % 3], true
from generate_series(1, 30) n;

-- Athletes 41 to 45: each misses one condition of the catalogue.
insert into athletes (id, slug, name, country_code, gender, kind, manager_price)
select pg_temp.athlete(a.n), 'full-draft-' || a.n, 'Hors Catalogue ' || a.n, 'FRA', a.sex,
       a.kind::athlete_kind, a.price
from (values (41, 'F', 'athlete', null), (42, 'F', 'team', 10), (43, 'X', 'athlete', 10),
             (44, 'M', 'athlete', 10), (45, 'M', 'athlete', 10)) a(n, sex, kind, price);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.athlete(a.n), coalesce(a.discipline, (select name from disciplines
                                                     where family = 'relay' order by name limit 1)),
       a.is_primary
from (values (41, '100 m', true), (42, '100 m', true), (43, '100 m', true),
             (44, '100 m', false), (45, null, true)) a(n, discipline, is_primary);

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
values (pg_temp.league(), 'Équipe pleine', pg_temp.player(1),
        (select rules from manager_rules) || '{"budget": 300}', '{}', now() - interval '1 minute');
insert into manager_members (league_id, user_id)
select pg_temp.league(), pg_temp.player(n) from generate_series(1, 2) n;

create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.player(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_player(int) to authenticated;
-- Player n drafts the athletes 1 to p_count at their price.
create function pg_temp.draft_first(p_n int, p_count int) returns void language sql as $$
  select pg_temp.as_player(p_n);
  select place_manager_draft(pg_temp.league(), pg_temp.athlete(a), 10)
  from generate_series(1, p_count) a;
$$;
grant execute on function pg_temp.draft_first(int, int) to authenticated;
create function pg_temp.bids_of(p_n int) returns int language sql as $$
  select count(*)::int from manager_bids
  where league_id = pg_temp.league() and user_id = pg_temp.player(p_n) and amount = 10
$$;
-- How many times this transaction read the race history, the costly part of the catalogue.
create function pg_temp.history_reads() returns bigint language sql volatile as $$
  select sum(seq_scan + coalesce(idx_scan, 0))::bigint from pg_stat_xact_user_tables
  where relname in ('race_history_meetings', 'race_history_entries')
$$;

-- A whole team --------------------------------------------------------------------------------
create temp table t_reads as select pg_temp.history_reads() as before;
set local role authenticated;
select lives_ok($$select pg_temp.draft_first(1, 16)$$, 'a player drafts a whole team of 16');
select is_empty($$select * from validate_manager_draft(pg_temp.league())$$,
  'validating it sets no athlete aside');
reset role;
select is(pg_temp.bids_of(1), 16, 'the 16 athletes are bids of round 1');
select is((select count(*)::int from manager_drafts where league_id = pg_temp.league()), 0,
  'and the draft is empty');
set local role authenticated;
select lives_ok($$select pg_temp.draft_first(2, 30)$$,
  'another player drafts the largest team of the quotas');
select is_empty($$select * from validate_manager_draft(pg_temp.league())$$,
  'validating it sets no athlete aside either');
reset role;
select is(pg_temp.bids_of(2), 30, 'the 30 athletes are bids of round 1');
select is(pg_temp.history_reads() - (select before from t_reads), 0::bigint,
  'drafting and validating never compute the participation of the athletes');

-- One definition of the catalogue ---------------------------------------------------------------
delete from manager_bids where league_id = pg_temp.league();
set local role authenticated;
select pg_temp.as_player(1);
select is((select count(*)::int from manager_catalogue(pg_temp.league())), 30,
  'the catalogue lists the 30 athletes and none of those that miss a condition');
select throws_ok(
  format('select place_manager_bid(%L, %L, 10)', pg_temp.league(), pg_temp.athlete(a.n)),
  'P0002', null, 'no bid on ' || a.why)
from (values (41, 'an athlete without a price'), (42, 'a team'), (43, 'a mixed entry'),
             (44, 'an athlete without a main discipline'), (45, 'a relay runner')) a(n, why);
select throws_ok(
  format('select place_manager_draft(%L, %L, 10)', pg_temp.league(), pg_temp.athlete(a.n)),
  'P0002', null, 'no draft line on ' || a.why)
from (values (41, 'an athlete without a price'), (42, 'a team'), (43, 'a mixed entry'),
             (44, 'an athlete without a main discipline'), (45, 'a relay runner')) a(n, why);

-- A line no longer valid -------------------------------------------------------------------------
select pg_temp.draft_first(1, 3);
reset role;
update athletes set manager_price = 11 where id = pg_temp.athlete(1);
set local role authenticated;
select results_eq($$select draft_athlete, refusal from validate_manager_draft(pg_temp.league())$$,
  $$values (pg_temp.athlete(1), 'below_price')$$,
  'a line below a price raised since is set aside, with why');
reset role;
select is(pg_temp.bids_of(1), 2, 'and the other lines are bids');

select * from finish();
rollback;
