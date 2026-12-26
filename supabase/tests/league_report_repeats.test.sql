-- pgTAP: a dismissed league is not brought back into the queue by the same player (#2675).
-- Players: 1 admin, 2 the owner of the leagues, 3 Gina and 4 Milo (who report).
-- Leagues: 5 dismissed from the queue, 6 from the list, 10 to 29 for the daily limit.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(21);

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('26750000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- A player reports a league, then the admin comes back.
create function pg_temp.report(p_player int, p_league int) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(p_player);
  perform report_league(pg_temp.p(p_league));
  perform pg_temp.act_as(1);
end $$;
-- The players whose report waits, as the admin's list counts them.
create function pg_temp.waiting(p_league int) returns int language sql as $$
  select report_count::int from admin_list_leagues() where league_id = pg_temp.p(p_league)
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int), pg_temp.report(int, int),
  pg_temp.waiting(int) to authenticated;

insert into auth.users (id, email)
select pg_temp.p(n), 'repeat' || n || '-2675@example.test' from generate_series(1, 4) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), (array['Admin2675', 'Kiko2675', 'Gina2675', 'Milo2675'])[n], now(), n = 1
from generate_series(1, 4) n;
insert into leagues (id, name, owner_id, is_public)
select pg_temp.p(n), 'Ligue 2675 n' || n, pg_temp.p(2), true
from generate_series(5, 29) n;
create temp table line (name text primary key, done jsonb);
grant all on line to authenticated;
set local role authenticated;

-- 1. Dismissed from the queue ----------------------------------------------------------------------
select pg_temp.report(3, 5);
insert into line values ('first', admin_decide_report('league', pg_temp.p(5), 'dismiss'));
select lives_ok($$select pg_temp.report(3, 5)$$, 'reporting a dismissed league again is no error');
select is(pg_temp.waiting(5), 0, 'but the same player does not bring it back');
select pg_temp.report(4, 5);
select is(pg_temp.waiting(5), 1, 'another player does');

-- « Annuler » brings the first report back, once.
select admin_undo_action((select (done ->> 'line')::uuid from line where name = 'first'));
select is(pg_temp.waiting(5), 2, 'undone, the first report waits again');
select pg_temp.report(3, 5);
select is(pg_temp.waiting(5), 2, 'once');
select throws_ok(format('select admin_undo_action(%L)',
  (select done ->> 'line' from line where name = 'first')), 'FT069', null, 'and it is undone once');

-- 2. Renamed ---------------------------------------------------------------------------------------
select admin_decide_report('league', pg_temp.p(5), 'dismiss');
select admin_rename_league(pg_temp.p(5), 'Ligue du jeudi');
select pg_temp.report(3, 5);
select pg_temp.report(4, 5);
select is(pg_temp.waiting(5), 2, 'under a new name, everyone reports it again');

-- A name the admin replaced was at fault: should it come back, it can be reported.
insert into line values ('content', admin_decide_report('league', pg_temp.p(5), 'content'));
select is(pg_temp.waiting(5), 0, 'the admin replaces the name');
select admin_rename_league(pg_temp.p(5), 'Ligue du jeudi');
select pg_temp.report(3, 5);
select is(pg_temp.waiting(5), 1, 'a replaced name that comes back is reported again');

-- 3. Dismissed or renamed from the list of leagues ---------------------------------------------------
select pg_temp.report(3, 6);
select admin_dismiss_league_reports(pg_temp.p(6));
select is(pg_temp.waiting(6), 0, 'dismissed from the list');
select pg_temp.report(3, 6);
select is(pg_temp.waiting(6), 0, 'the same player does not bring it back either');
select pg_temp.report(4, 6);
select is(pg_temp.waiting(6), 1, 'another player does');
select admin_rename_league(pg_temp.p(6), 'Ligue du vendredi');
select pg_temp.report(3, 6);
select is(pg_temp.waiting(6), 1, 'and everyone under a new name');
reset role;
select results_eq(
  $$select payload, reversible, admin_id from admin_actions
    where payload ->> 'league' = pg_temp.p(6)::text and payload ? 'action'$$,
  $$select jsonb_build_object('league', pg_temp.p(6), 'name', 'Ligue 2675 n6',
                              'action', 'dismiss_reports'), false, pg_temp.p(1)$$,
  'the Historique says it as before');
select is(
  (select payload from admin_actions
   where payload ->> 'league' = pg_temp.p(6)::text and payload ? 'renamed_to'),
  jsonb_build_object('league', pg_temp.p(6), 'renamed_from', 'Ligue 2675 n6',
                     'renamed_to', 'Ligue du vendredi'),
  'the renaming too');

-- 4. The 20 reports of 24 hours ----------------------------------------------------------------------
-- Milo's reports so far are a day old; then 20 leagues, each handled at once, in the three ways.
update league_reports set created_at = now() - interval '25 hours' where user_id = pg_temp.p(4);
update private.handled_league_reports set created_at = now() - interval '25 hours'
where user_id = pg_temp.p(4);
set local role authenticated;
select lives_ok($t$
  do $do$
  begin
    for n in 10..28 loop
      perform pg_temp.report(4, n);
      case n % 3
        when 0 then perform admin_decide_report('league', pg_temp.p(n), 'dismiss');
        when 1 then perform admin_dismiss_league_reports(pg_temp.p(n));
        else perform admin_rename_league(pg_temp.p(n), 'Ligue neuve ' || n);
      end case;
    end loop;
  end $do$ $t$, 'nineteen reports, handled one after another');
select lives_ok($$select pg_temp.report(4, 11)$$, 'the 20th, on a league renamed since');
select throws_ok($$select pg_temp.report(4, 29)$$, 'FT035', null,
  'the 21st is refused: the handled ones count');
select lives_ok($$select pg_temp.report(4, 12)$$,
  'a league dismissed for this player still answers without an error');
select pg_temp.act_as(1);
select is(pg_temp.waiting(12), 0, 'and stays out of the queue');
select lives_ok($$select pg_temp.report(3, 29)$$, 'another player has their own limit');

select * from finish();
rollback;
