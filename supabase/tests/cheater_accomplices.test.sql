-- pgTAP: issue #2366 (v0.78 attack tests): one person with several accounts in the prediction game, by
-- direct calls. What the accomplices do not bring: a club ranked thanks to silent accounts, a
-- place in a league once its last final is locked, a sanction obtained by reporting together, a
-- trophy kept after the admin excludes the group. The attacks that work have their own issues; their
-- cases are not here. The results are in docs/securite/carte-des-attaques.md.
--   Players: 1 the cheater, 2 to 4 their other accounts, 5 and 6 two fair players, 7 the admin,
--   8 an account that comes too late.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(34);

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('c2366000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.c(n int) returns uuid language sql immutable as $$
  select ('c2366000-0000-0000-00cc-00000000000' || n)::uuid
$$;
create function pg_temp.act(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- The error code of a call sent by player n, « ok » without one.
create function pg_temp.sent(n int, p_call text) returns text language plpgsql as $$
begin
  perform pg_temp.act(n);
  execute 'select ' || p_call;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
create function pg_temp.league(p_name text) returns uuid language sql stable security definer as $$
  select id from public.leagues where name = p_name
$$;
create function pg_temp.season() returns int language sql stable security definer as $$
  select public.season_of(ends_on) from public.competitions where slug = 'complices-1'
$$;
grant execute on function pg_temp.u(int), pg_temp.c(int), pg_temp.act(int), pg_temp.sent(int, text),
  pg_temp.league(text), pg_temp.season() to authenticated;

insert into auth.users (id, email)
select pg_temp.u(n), 'complice-' || n || '@example.test' from generate_series(1, 8) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.u(n), 'Complice ' || chr(64 + n), now(), n = 7 from generate_series(1, 8) n;
-- The first meeting is played during the test, the second one is for later.
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.c(n), 'complices-' || n, 'Complices ' || n, d, d
from generate_series(1, 2) n,
  lateral (select (now() at time zone 'Europe/Paris')::date + 10 * (n - 1) as d) x;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.c(n), 'complices-' || n, '100 m', 'F', t, t
from generate_series(1, 2) n, lateral (select now() + interval '1 hour' + (n - 1) * interval '10 days' as t) x;

-- A private league of the cheater with their accounts and the fair players, and a public one.
set local role authenticated;
select pg_temp.act(1);
select set_config('test.code', invite_code, true)
from create_league('Ligue Complices', array['complices-1']);
select create_league('Publique Complices', array['complices-1'], true);
select create_league('Familles Complices', array['complices-1'], false, array['throws']);
do $$ begin
  for n in 2..6 loop
    perform pg_temp.act(n);
    perform join_league(current_setting('test.code'));
  end loop;
  perform leave_league(pg_temp.league('Ligue Complices'));
end $$;

-- 1. Silent accounts in a club --------------------------------------------------------------------
reset role;
insert into clubs (id, name, source, validated)
values (pg_temp.c(9), 'Club des Complices', 'admin', true);
update profiles set club_id = pg_temp.c(9) where id in (select pg_temp.u(n) from generate_series(1, 4) n);
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select pg_temp.u(n), pg_temp.c(1), e.id, 'prediction', 10 * n, 'test'
from generate_series(1, 2) n, events e where e.slug = 'complices-1';
set local role authenticated;
select pg_temp.act(5);
select is((select count(*)::int from club_ranking(array['complices-1'], 3)
           where club_id = pg_temp.c(9)), 0,
  'accounts without a point do not make a club reach the minimum of players');
select is((select players || ' players, ' || average from club_ranking(array['complices-1'], 2)
           where club_id = pg_temp.c(9)), '2 players, 15.0',
  'nor do they count in its average');

-- 2. Reporting together ---------------------------------------------------------------------------
select is((select array_agg(pg_temp.sent(n, x) order by n, x) from generate_series(2, 4) n,
             unnest(array['report_pseudo(''Complice E'', ''offensive'')',
                          format('report_league(%L)', pg_temp.league('Publique Complices'))]) x),
  array_fill('ok'::text, array[6]), 'three accounts report the same player and the same league');
select is(pg_temp.sent(2, 'report_pseudo(''Complice E'', ''offensive'')'), 'ok',
  'one of them again: nothing more');
reset role;
select is((select count(*)::int from player_sanctions where user_id = pg_temp.u(5)), 0,
  'no sanction comes without an admin');
select is((select pseudo from profiles where id = pg_temp.u(5)), 'Complice E', 'the pseudo stays');
select is((select count(*)::int from leagues where name = 'Publique Complices' and is_public), 1,
  'the league stays, under its name');
set local role authenticated;
select pg_temp.act(7);
select is((select (r ->> 'kind') || ' ' || (r ->> 'players')
           from (select admin_next_report(pg_temp.u(5)) -> 'report' as r) x), 'pseudo 3',
  'the admin reads how many accounts reported it, each one once');

-- 3. After the last final: no account comes in any more ------------------------------------------
reset role;
insert into league_moments (league_id, key, kind, user_id)
values (pg_temp.league('Ligue Complices'), 'new_leader:complices', 'new_leader', pg_temp.u(1));
update events set starts_at = now() - interval '1 hour', lock_at = now() - interval '1 hour'
where slug = 'complices-1';
update competitions set starts_on = starts_on - 1, ends_on = ends_on - 1 where id = pg_temp.c(1);
set local role authenticated;
select is(pg_temp.sent(8, format('join_league(%L)', current_setting('test.code'))), 'FT032',
  'a new account does not enter with the code');
select is(pg_temp.sent(8, format('join_public_league(%L)', pg_temp.league('Publique Complices'))),
  'FT032', 'nor in a public league');
select is(pg_temp.sent(6, format('rejoin_league(%L)', pg_temp.league('Ligue Complices'))), 'FT032',
  'an account gone does not come back');
select is(pg_temp.sent(1, format('add_league_competition(%L, ''complices-1'')',
                                 pg_temp.league('Publique Complices'))), 'FT009',
  'the creator does not add a competition already over');
select is(pg_temp.sent(1, format('regenerate_league_code(%L)', pg_temp.league('Ligue Complices'))),
  'ok', 'the creator changes the code');
select set_config('test.code', invite_code, true) from leagues where name = 'Ligue Complices';
select is(pg_temp.sent(8, format('join_league(%L)', current_setting('test.code'))), 'FT032',
  'and the new code opens nothing either');
select is(pg_temp.sent(5, format('add_moment_reaction(%L, ''new_leader:complices'', ''clap'')',
                                 pg_temp.league('Ligue Complices'))), 'ok',
  'a member still reacts to the evening');
select is(array_agg(pg_temp.sent(6, format(x, pg_temp.league('Ligue Complices')))),
  array['42501', '42501', '42501'], 'an account gone neither reacts, nor writes, nor takes back')
from unnest(array['add_moment_reaction(%L, ''new_leader:complices'', ''clap'')',
                  'send_moment_message(%L, ''new_leader:complices'', ''well_played'')',
                  'remove_moment_reaction(%L, ''new_leader:complices'', ''clap'')']) x;
select pg_temp.act(6);
select is((select count(*)::int from league_feed(pg_temp.league('Ligue Complices')))
        + (select count(*)::int from league_feed_reactions(pg_temp.league('Ligue Complices'))), 0,
  'nor reads the feed');
select ok(not shares_a_league(pg_temp.u(5)), 'and shares no league with the members any more');

select is(pg_temp.sent(1, format('add_league_family(%L, ''sprint'')',
                                 pg_temp.league('Familles Complices'))), 'ok',
  'the creator adds the family of the final already run');
select ok((select f.added_at > e.lock_at from league_families f, events e
           where f.league_id = pg_temp.league('Familles Complices') and f.family = 'sprint'
             and e.slug = 'complices-1'), 'dated after its lock: that final is left out');

-- 4. The league handed over to an accomplice after the evening ------------------------------------
select is(pg_temp.sent(5, format('transfer_league(%L, %L)', pg_temp.league('Ligue Complices'),
                                 pg_temp.u(2))), '42501', 'only the creator hands the league over');
select is(pg_temp.sent(1, format('transfer_league(%L, %L)', pg_temp.league('Ligue Complices'),
                                 pg_temp.u(2))), 'ok', 'the cheater gives it to another account');
select is(pg_temp.sent(1, format('remove_league_member(%L, %L)', pg_temp.league('Ligue Complices'),
                                 pg_temp.u(5))), '42501', 'and runs it no more');

-- 5. The trophies drawn, then the group excluded --------------------------------------------------
create function pg_temp.draw(variadic p_podium int[]) returns text language sql as $$
  select format('admin_replace_trophies(%s, %L)', pg_temp.season(), (
    select jsonb_agg(jsonb_build_object('user_id', pg_temp.u(n), 'kind', 'league',
      'metal', (array['gold', 'silver', 'bronze'])[place], 'league_id', pg_temp.league('Ligue Complices'),
      'league_name', 'Ligue Complices', 'animal', 'guepard'))
    from unnest(p_podium) with ordinality as x(n, place)))
$$;
create function pg_temp.roll() returns text language sql as $$
  select string_agg(pseudo || ' ' || metal, ', ' order by metal = 'bronze', metal = 'silver')
  from admin_trophy_roll(pg_temp.season(), pg_temp.league('Ligue Complices'))
$$;
select is(array[pg_temp.sent(1, pg_temp.draw(1, 2, 3)),
                pg_temp.sent(1, format('admin_trophy_counts(%s)', pg_temp.season()))],
  array['42501', '42501'], 'a player neither draws the trophies nor counts them');
select is(pg_temp.sent(7, pg_temp.draw(1, 2, 3)), 'ok', 'the podium of the accounts is drawn');
select is(pg_temp.roll(), 'Complice A gold, Complice B silver, Complice C bronze',
  'the three accounts hold it');
select is(pg_temp.sent(7, format('admin_exclude_from_ranking(%L, %L, %s, ''multi_account'')',
    array[pg_temp.u(1), pg_temp.u(2), pg_temp.u(3)], pg_temp.league('Ligue Complices'),
    pg_temp.season())), 'ok', 'the admin excludes them after the draw');
select is((select count(*)::int from jsonb_array_elements(admin_trophy_facts(pg_temp.season())
             -> 'exclusions') x where x ->> 'league_id' = pg_temp.league('Ligue Complices')::text), 3,
  'the next draw knows it');
select is(pg_temp.sent(7, pg_temp.draw(5)), 'ok', 'the podium is drawn again');
select is(pg_temp.roll(), 'Complice E gold', 'the fair player holds it, the accounts nothing');
select is((select count(*)::int from admin_season_trophies(pg_temp.season())
           where league_id = pg_temp.league('Ligue Complices')), 1, 'no trophy is left behind');
select is((select count(*)::int from admin_trophy_leagues(pg_temp.season())
           where league_id = pg_temp.league('Ligue Complices')), 1, 'the league is listed once');
select is((select total from admin_trophy_counts(pg_temp.season()) where kind = 'league'),
  (select count(*) from admin_season_trophies(pg_temp.season()) where kind = 'league'),
  'the counts follow the trophies');
select is((select count(*)::int from admin_trophy_counts(pg_temp.season() + 50)), 0,
  'a season without a trophy counts nothing');

select * from finish();
rollback;
