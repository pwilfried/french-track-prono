-- pgTAP: the attacks of the v0.75 break check that the database pushes back (#2599). Around the
-- fixes shipped with the milestone: the competitions of a Manager league (#2818), the catalogue
-- behind the bids (#2821), and what a record read keeps of the one it replaced (#2798 to #2800).
-- Their own tests play the normal path; here, a player who calls the API directly.
-- Rolled back at the end.
begin;
select plan(38);

create function pg_temp.player(n int) returns uuid language sql immutable as
$$ select ('25990000-0000-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.athlete(n int) returns uuid language sql immutable as
$$ select ('25990000-aaaa-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.competition(n int) returns uuid language sql immutable as
$$ select ('25990000-cccc-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.league() returns uuid language sql stable as
$$ select id from manager_leagues where name = 'Ligue Attaquee' $$;
create function pg_temp.as_player(n int) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', pg_temp.player(n),
     'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
grant execute on function pg_temp.player(int), pg_temp.athlete(int), pg_temp.competition(int),
  pg_temp.league(), pg_temp.as_player(int) to authenticated, anon;

insert into auth.users (id, email)
select pg_temp.player(n), 'v075-attack-' || n || '@example.test' from generate_series(1, 3) n;
insert into profiles (id, pseudo, age_confirmed_at)
select pg_temp.player(n), 'Attaque Install ' || n, now() from generate_series(1, 3) n;

-- Competitions 1 to 5 to come; 6 started a minute ago; 7 to come, but a draft.
insert into competitions (id, slug, name, starts_on, ends_on, is_draft)
select pg_temp.competition(n), 'v075-attack-' || n, 'Attaque ' || n,
       (now() at time zone 'Europe/Paris')::date + 30 + n,
       (now() at time zone 'Europe/Paris')::date + 30 + n, n = 7
from generate_series(1, 7) n;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
values (pg_temp.competition(6), 'v075-attack-6-100m', '100 m', 'M',
        now() - interval '1 minute', now() - interval '1 minute');
insert into manager_competitions (competition_id)
select pg_temp.competition(n) from generate_series(1, 7) n;

insert into athletes (id, slug, name, country_code, gender, manager_price, world_athletics_id,
                      world_athletics_status)
select pg_temp.athlete(n), 'v075-attack-' || n, 'Attaque Athlète ' || n, 'FRA', 'M',
       case n when 1 then 10 end, '2599000' || n, 'linked'
from generate_series(1, 2) n;
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.athlete(n), '100 m', true from generate_series(1, 2) n;

-- 1. The competitions of a Manager league ----------------------------------------------------------
set local role authenticated;
select pg_temp.as_player(1);
select lives_ok($$select create_manager_league('Ligue Attaquee', false,
    array(select pg_temp.competition(n) from generate_series(1, 3) n), 4)$$,
  'a player creates a league on three competitions to come');
select is_empty(
  $$select 1 from list_manager_available_competitions()
    where competition_id in (pg_temp.competition(6), pg_temp.competition(7))$$,
  'neither a started competition nor a draft is offered');
select throws_ok(
  format('select set_manager_competitions(pg_temp.league(), %s, 4)', a.list), 'FT027', null,
  a.why || ' is refused')
from (values
  ('null', 'no list'),
  ('''{}''', 'an empty list'),
  ('array[null, null, null]::uuid[]', 'a list of nothing'),
  ('array_fill(pg_temp.competition(1), array[3])', 'one competition three times'),
  ('array[pg_temp.competition(1), pg_temp.competition(2), pg_temp.competition(6)]',
   'a started competition slipped in'),
  ('array[pg_temp.competition(1), pg_temp.competition(2), pg_temp.competition(7)]',
   'a draft slipped in'),
  ('array[pg_temp.competition(1), pg_temp.competition(2), gen_random_uuid()]',
   'an unknown competition')) a(list, why);
select pg_temp.as_player(2);
select throws_ok(
  $$select set_manager_competitions(pg_temp.league(),
      array(select pg_temp.competition(n) from generate_series(1, 4) n), 4)$$,
  '42501', null, 'a player who is not the creator does not change them');
select throws_ok($$update manager_leagues set competition_ids = '{}'$$, '42501', null,
  'nor writes them without the function');
reset role;
select is((select cardinality(competition_ids) from manager_leagues where id = pg_temp.league()), 3,
  'and the league keeps its three competitions');

-- 2. The catalogue behind the bids -----------------------------------------------------------------
update manager_leagues set mercato_opened_at = now() - interval '1 minute'
where id = pg_temp.league();
set local role authenticated;
select pg_temp.as_player(1);
select throws_ok('select * from private.manager_catalogue_athletes', '42501', null,
  'a player does not read the view behind the catalogue');
select throws_ok(format('select %s(pg_temp.league(), pg_temp.athlete(%s), %s)', f.name, a.n, a.amount),
  a.code, null, format('%s: %s is refused', f.name, a.why))
from (values ('place_manager_bid'), ('place_manager_draft')) f(name),
     (values (2, '10', 'P0002', 'an athlete without a price'),
             (1, 'null', 'FT017', 'no amount'),
             (1, '-10', 'FT017', 'a negative amount'),
             (1, '2147483647', 'FT018', 'the largest amount')) a(n, amount, code, why);
select pg_temp.as_player(3);
select throws_ok(format('select %s(pg_temp.league(), pg_temp.athlete(1), 10)', name), '42501', null,
  name || ': a player outside the league is refused')
from (values ('place_manager_bid'), ('place_manager_draft')) f(name);
select throws_ok('select * from manager_catalogue(pg_temp.league())', '42501', null,
  'nor do they read its catalogue');
reset role;
select is((select count(*)::int from manager_bids where league_id = pg_temp.league())
          + (select count(*)::int from manager_drafts where league_id = pg_temp.league()), 0,
  'no refused bid or draft line is kept');

-- 3. The records read ------------------------------------------------------------------------------
-- Read a hundred times: what the record replaced is kept once, not one level deeper each time.
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, source)
values (pg_temp.athlete(1), '100 m', 'pr', '10.50', 10.50, 'admin');
select admin_wa_save_record(pg_temp.athlete(1), '25990001', '100 m', 'pr', 'outdoor', m::text, m,
                            '2026-05-20', 'Meeting Attaque')
from (select 10.40 - (n % 2) * 0.10 as m from generate_series(1, 100) n) marks;
select is((select before_read #>> '{record,mark}' from athlete_records
           where athlete_id = pg_temp.athlete(1)), '10.50',
  'a page read a hundred times still knows the record it replaced');
select cmp_ok((select length(before_read::text) from athlete_records
               where athlete_id = pg_temp.athlete(1)), '<', 1000, 'and keeps it once');

set local role authenticated;
select pg_temp.as_player(1);
select throws_ok(
  $$update athlete_records set before_read = '{"record": null}'
    where athlete_id = pg_temp.athlete(1)$$,
  '42501', null, 'a player does not rewrite what a record replaced');
select throws_ok(
  $$select admin_wa_save_record(pg_temp.athlete(1), '25990001', '100 m', 'pr', 'outdoor', '9.00', 9,
      '2026-05-20', 'Faux')$$, '42501', null, 'nor saves a mark as read on World Athletics');
select throws_ok(
  $$select admin_wikidata_save_record(pg_temp.athlete(1), 'Q1', '100 m', '9.00', 9, null, null)$$,
  '42501', null, 'nor as read on Wikidata');
select throws_ok(
  $$select admin_settle_record_gap(pg_temp.athlete(1), '100 m', 'pr', 'take')$$,
  '42501', null, 'nor settles a gap');
select throws_ok(
  $$select admin_merge_athlete(pg_temp.athlete(1), pg_temp.athlete(2))$$,
  '42501', null, 'nor merges two athletes');
select throws_ok(
  $$select private.put_record_back(pg_temp.athlete(1), '100 m', 'pr', 'outdoor', null)$$,
  '42501', null, 'nor puts a record back');
reset role;
select is((select mark from athlete_records where athlete_id = pg_temp.athlete(1)), '10.40',
  'the record attacked did not change');

-- 4. A visitor -------------------------------------------------------------------------------------
set local role anon;
select throws_ok(a.call, '42501', null, 'a visitor does not call ' || a.name)
from (values
  ('list_manager_available_competitions', 'select list_manager_available_competitions()'),
  ('manager_catalogue', 'select manager_catalogue(gen_random_uuid())'),
  ('place_manager_bid', 'select place_manager_bid(gen_random_uuid(), gen_random_uuid(), 10)'),
  ('admin_settle_record_gap', $$select admin_settle_record_gap(gen_random_uuid(), '100 m', 'pr', 'keep')$$)
) a(name, call);
reset role;

select * from finish();
rollback;
