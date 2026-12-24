-- pgTAP: break check of v0.66.1 (#2412), limited to its fixes #2409, #2410 and #2411. Attacks
-- replayed on published Manager express evenings:
-- - the lock, after each way of moving its events: a start corrected into the past, the whole
--   competition shifted into the past, an event reopened after a result entered by mistake. No team
--   changes after the first start.
-- - an event deleted and an athlete taken off the start list, before and after the lock: no evening
--   left without a valid team, the credits spent stay those of the athletes picked.
-- - a blocked, then unblocked, player's team read by a league mate: hidden, then visible again.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(31);

insert into auth.users (id, email) values
  ('e2412000-0000-0000-0000-000000000001', 'joueuse@example.test'),
  ('e2412000-0000-0000-0000-000000000002', 'amie@example.test'),
  ('e2412000-0000-0000-0000-000000000004', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('e2412000-0000-0000-0000-000000000001', 'Joueuse Casse', now()),
  ('e2412000-0000-0000-0000-000000000002', 'Amie Casse', now()),
  ('e2412000-0000-0000-0000-000000000004', 'Admin Casse', now());
update profiles set is_admin = true where id = 'e2412000-0000-0000-0000-000000000004';
insert into leagues (id, name, owner_id) values
  ('e2412000-0000-0000-0000-0000000000aa', 'Ligue Casse', 'e2412000-0000-0000-0000-000000000001');
insert into league_members (league_id, user_id) values
  ('e2412000-0000-0000-0000-0000000000aa', 'e2412000-0000-0000-0000-000000000001'),
  ('e2412000-0000-0000-0000-0000000000aa', 'e2412000-0000-0000-0000-000000000002')
on conflict do nothing;

-- Five competitions, each with a sprint, a distance race and a field event, 10 days ahead.
insert into competitions (slug, name, starts_on, ends_on)
select 'casse-' || k, 'Meeting Casse ' || k, current_date + 10, current_date + 10
from unnest(array['a', 'b', 'c', 'd', 'e']) k;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, 'c' || right(c.slug, 1) || '-' || t.slug, t.discipline, t.gender, t.starts_at, t.starts_at
from (values
  ('100m', '100 m', 'F', now() + interval '10 days 1 hour'),
  ('1500m', '1500 m', 'M', now() + interval '10 days 2 hours'),
  ('longueur', 'Saut en longueur', 'F', now() + interval '10 days 3 hours'))
  as t(slug, discipline, gender, starts_at)
cross join competitions c where c.slug like 'casse-%';
insert into athletes (slug, name, country_code, gender)
select e.slug || '-' || n, 'Casse ' || e.slug || ' ' || n, 'FRA', 'F'
from events e, generate_series(1, 5) n where e.slug like 'c_-%';
insert into entries (event_id, athlete_id)
select e.id, a.id from events e join athletes a on a.slug like e.slug || '-%'
where e.slug like 'c_-%';

create function pg_temp.event_prices(p_slug text) returns jsonb language sql stable as $$
  select jsonb_build_object('event_id', e.id, 'prices',
    (select jsonb_agg(jsonb_build_object('athlete_id', a.id, 'price', (array[15, 12, 10, 7, 4])[a.n]))
     from (select a.id, row_number() over (order by a.slug) as n
           from entries en join athletes a on a.id = en.athlete_id where en.event_id = e.id) a))
  from events e where e.slug = p_slug
$$;
grant execute on function pg_temp.event_prices(text) to authenticated;
-- A team of the competition `k`: the `n`-th entrant of each event (29 credits with n = 3, 4, 2).
create function pg_temp.team(p_k text, p_a int, p_b int, p_c int) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('event_id', e.id, 'athlete_id', a.id))
  from (values ('100m', p_a), ('1500m', p_b), ('longueur', p_c)) t(slug, n)
  join events e on e.slug = 'c' || p_k || '-' || t.slug
  join athletes a on a.slug = e.slug || '-' || t.n
$$;
grant execute on function pg_temp.team(text, int, int, int) to authenticated;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
create function pg_temp.start_list_without(p_slug text, p_n int) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('athlete_id', a.id))
  from events e join athletes a on a.slug like e.slug || '-%'
  where e.slug = p_slug and a.slug <> p_slug || '-' || p_n
$$;
grant execute on function pg_temp.start_list_without(text, int) to authenticated;
-- The athletes the player picked on the evening `k`, in event order (read as the owner).
create function pg_temp.picks_of(p_k text, p_user uuid) returns text language sql stable as $$
  select string_agg(a.slug, ' ' order by a.slug)
  from express_picks p join athletes a on a.id = p.athlete_id
  join express_evenings v on v.id = p.evening_id
  join competitions c on c.id = v.competition_id
  where c.slug = 'casse-' || p_k and p.user_id = p_user
$$;
-- Credits spent minus the prices of the athletes picked: 0 when the team is consistent.
create function pg_temp.credit_gap(p_k text, p_user uuid) returns int language sql stable as $$
  select (t.spent - coalesce((select sum(x.price) from express_picks k
                              join express_prices x using (evening_id, event_id, athlete_id)
                              where k.evening_id = t.evening_id and k.user_id = t.user_id), 0))::int
  from express_teams t join express_evenings v on v.id = t.evening_id
  join competitions c on c.id = v.competition_id
  where c.slug = 'casse-' || p_k and t.user_id = p_user
$$;
create function pg_temp.lock_passed(p_k text) returns boolean language sql stable as $$
  select v.lock_at <= now() from express_evenings v join competitions c on c.id = v.competition_id
  where c.slug = 'casse-' || p_k
$$;

create temp table evening (k text primary key, id uuid);
grant select, insert on evening to authenticated;
set local role authenticated;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
insert into evening select k, admin_create_express_evening('casse-' || k)
from unnest(array['a', 'b', 'c', 'd', 'e']) k;
select admin_save_express_evening(id, 30, 3, jsonb_build_array(
  pg_temp.event_prices('c' || k || '-100m'), pg_temp.event_prices('c' || k || '-1500m'),
  pg_temp.event_prices('c' || k || '-longueur')))
from evening;
select admin_publish_express_evening(id) from evening;

select pg_temp.as_user('e2412000-0000-0000-0000-000000000001');
select save_express_team(id, pg_temp.team(k, 3, 4, 2)) from evening;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000002');
select save_express_team(id, pg_temp.team('d', 1, 5, 5)) from evening where k = 'd';

-- ---------------------------------------------------------------------------------------------
-- The lock, after each way of moving its events.
-- ---------------------------------------------------------------------------------------------

-- 1. A: the start of the 100 m corrected into the past (no reopening, no reason needed).
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
select admin_update_event('ca-100m', 'final', now() - interval '1 minute', now() - interval '1 minute');
select pg_temp.as_user('e2412000-0000-0000-0000-000000000001');
select throws_ok($$select save_express_team((select id from evening where k = 'a'),
                                            pg_temp.team('a', 5, 4, 2))$$,
  'FT095', null, 'a start corrected into the past locks the team at once');
-- Moving the other events later does not reopen it.
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
select admin_update_event('ca-1500m', 'final', now() + interval '20 days', now() + interval '20 days');
select pg_temp.as_user('e2412000-0000-0000-0000-000000000001');
select throws_ok($$select save_express_team((select id from evening where k = 'a'),
                                            pg_temp.team('a', 5, 4, 2))$$,
  'FT095', null, 'moving the other events later does not reopen a started evening');
reset role;
select is(pg_temp.picks_of('a', 'e2412000-0000-0000-0000-000000000001'),
  'ca-100m-3 ca-1500m-4 ca-longueur-2', 'the team of the corrected evening is unchanged');

-- 2. B: the whole competition shifted 11 days earlier, into the past.
set local role authenticated;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
select admin_shift_competition_events('casse-b', -11);
reset role;
select ok(pg_temp.lock_passed('b'), 'a competition shifted into the past locks its evening');
set local role authenticated;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000001');
select throws_ok($$select save_express_team((select id from evening where k = 'b'),
                                            pg_temp.team('b', 5, 4, 2))$$,
  'FT095', null, 'a team is refused on a competition shifted into the past');
-- Shifting it back to the future does not reopen it.
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
select admin_shift_competition_events('casse-b', 11);
select pg_temp.as_user('e2412000-0000-0000-0000-000000000001');
select throws_ok($$select save_express_team((select id from evening where k = 'b'),
                                            pg_temp.team('b', 5, 4, 2))$$,
  'FT095', null, 'shifting it back to the future does not reopen it');
reset role;
select is(pg_temp.picks_of('b', 'e2412000-0000-0000-0000-000000000001'),
  'cb-100m-3 cb-1500m-4 cb-longueur-2', 'the team of the shifted evening is unchanged');

-- 3. C: a result of the 1500 m entered by mistake before the start, then cleared, and the event
-- reopened with a reason.
set local role authenticated;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
select admin_set_performances((select id from events where slug = 'cc-1500m'),
  (select jsonb_agg(jsonb_build_object('athlete_id', a.id, 'status', 'ok', 'place', n))
   from generate_series(1, 3) n join athletes a on a.slug = 'cc-1500m-' || n));
select admin_set_performances((select id from events where slug = 'cc-1500m'), '[]');
select lives_ok($$select admin_update_event('cc-1500m', 'final',
                    (select starts_at from events where slug = 'cc-1500m'),
                    (select starts_at from events where slug = 'cc-1500m'), true, 'result entered by mistake')$$,
  'the admin reopens the event after clearing the result');
reset role;
select ok((select lock_at > now() from events where slug = 'cc-1500m'), 'the event is open again');
select ok(pg_temp.lock_passed('c'), 'the evening stays locked: its teams were read');
set local role authenticated;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000001');
select throws_ok($$select save_express_team((select id from evening where k = 'c'),
                                            pg_temp.team('c', 5, 4, 2))$$,
  'FT095', null, 'a team is refused on an evening whose event was reopened');
reset role;
select is(pg_temp.picks_of('c', 'e2412000-0000-0000-0000-000000000001'),
  'cc-100m-3 cc-1500m-4 cc-longueur-2', 'the team of the reopened evening is unchanged');

-- 4. The admin cannot reopen a locked evening by writing its lock.
set local role authenticated;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
select throws_ok($$update express_evenings set lock_at = now() + interval '1 day'
                   where id = (select id from evening where k = 'a')$$,
  '42501', null, 'the lock of a published evening is not written by hand');

-- ---------------------------------------------------------------------------------------------
-- Events and athletes leaving a published evening.
-- ---------------------------------------------------------------------------------------------

-- 5. E, before the lock: a direct delete of an event, bypassing admin_delete_event. The API deletes
-- nothing (no policy); the table owner is refused by the trigger.
delete from events where slug = 'ce-1500m';
reset role;
select is((select count(*)::int from events where slug = 'ce-1500m'), 1,
  'a direct delete through the API leaves the event of an open evening');
select throws_ok($$delete from events where slug = 'ce-1500m'$$,
  'FT100', null, 'a direct delete by the table owner is refused too');
set local role authenticated;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');

-- 6. E, before the lock: the picked athlete leaves the start list, then comes back on it. They stay
-- a withdrawal (#2420 tracks it): the team is still consistent.
select set_start_list((select id from events where slug = 'ce-1500m'),
                      pg_temp.start_list_without('ce-1500m', 4));
select set_start_list((select id from events where slug = 'ce-1500m'),
                      pg_temp.start_list_without('ce-1500m', 0));
select pg_temp.as_user('e2412000-0000-0000-0000-000000000001');
select throws_ok($$select save_express_team((select id from evening where k = 'e'),
                                            pg_temp.team('e', 3, 4, 2))$$,
  'FT098', null, 'an athlete back on the start list stays a withdrawal until the sheet is cleared');
select is(save_express_team((select id from evening where k = 'e'), pg_temp.team('e', 3, 5, 2)), 26,
  'the player replaces them and saves a valid team');
reset role;
select is(pg_temp.credit_gap('e', 'e2412000-0000-0000-0000-000000000001'), 0,
  'the credits spent are those of the athletes picked');

-- 7. D, after the lock: the 100 m corrected into the past, then the picked 1500 m athlete leaves
-- the start list.
set local role authenticated;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
select admin_update_event('cd-100m', 'final', now() - interval '1 minute', now() - interval '1 minute');
select lives_ok($$select set_start_list((select id from events where slug = 'cd-1500m'),
                                        pg_temp.start_list_without('cd-1500m', 4))$$,
  'an athlete of a locked evening leaves the start list');
reset role;
select is(pg_temp.picks_of('d', 'e2412000-0000-0000-0000-000000000001'),
  'cd-100m-3 cd-1500m-4 cd-longueur-2', 'after the lock, the team keeps the athlete who left');
select is(pg_temp.credit_gap('d', 'e2412000-0000-0000-0000-000000000001'), 0,
  'after the lock, the credits spent are still those of the athletes picked');
select is((select ep.status from event_performances ep join events e on e.id = ep.event_id
           join athletes a on a.id = ep.athlete_id where e.slug = 'cd-1500m' and a.slug = 'cd-1500m-4'),
  'dns', 'the athlete who left scores as a withdrawal');

-- 8. D, after the lock: an event deleted (called off). Each team loses that pick only.
set local role authenticated;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
select lives_ok($$select admin_delete_event('cd-longueur')$$, 'an event of a locked evening is called off');
reset role;
select is(pg_temp.picks_of('d', 'e2412000-0000-0000-0000-000000000001'),
  'cd-100m-3 cd-1500m-4', 'the player keeps their other picks');
select is(pg_temp.picks_of('d', 'e2412000-0000-0000-0000-000000000002'),
  'cd-100m-1 cd-1500m-5', 'their friend keeps theirs');
set local role authenticated;
select pg_temp.as_user('e2412000-0000-0000-0000-000000000002');
select is((select count(*)::int from express_ranking((select id from evening where k = 'd'))), 2,
  'both teams are still ranked');

-- ---------------------------------------------------------------------------------------------
-- A blocked, then unblocked, player's team read by a league mate (evening D, locked).
-- ---------------------------------------------------------------------------------------------

-- 9. Blocked.
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
select admin_set_player_blocked('e2412000-0000-0000-0000-000000000001', true);
select pg_temp.as_user('e2412000-0000-0000-0000-000000000002');
select is((select count(*)::int from express_picks
           where user_id = 'e2412000-0000-0000-0000-000000000001'
             and evening_id = (select id from evening where k = 'd')),
  0, 'a league mate reads no pick of a blocked player');
select is((select count(*)::int from express_teams
           where user_id = 'e2412000-0000-0000-0000-000000000001'),
  0, 'a league mate reads no team of a blocked player');
select is((select count(*)::int from express_ranking((select id from evening where k = 'd'), true)
           where user_id = 'e2412000-0000-0000-0000-000000000001'),
  0, 'the league ranking leaves the blocked player out');

-- 10. Unblocked.
select pg_temp.as_user('e2412000-0000-0000-0000-000000000004');
select admin_set_player_blocked('e2412000-0000-0000-0000-000000000001', false);
select pg_temp.as_user('e2412000-0000-0000-0000-000000000002');
select is((select count(*)::int from express_picks
           where user_id = 'e2412000-0000-0000-0000-000000000001'
             and evening_id = (select id from evening where k = 'd')),
  2, 'once unblocked, a league mate reads their picks again');
select is((select count(*)::int from express_ranking((select id from evening where k = 'd'), true)
           where user_id = 'e2412000-0000-0000-0000-000000000001'),
  1, 'once unblocked, they are back in the league ranking');

select * from finish();
rollback;
