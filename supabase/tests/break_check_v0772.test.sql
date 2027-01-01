-- pgTAP: the attacks of the v0.77.2 break check that the database pushes back (#3087), on a
-- championship of two heats, two semi-finals and a final. A closed final by a direct call, rounds
-- linked where they should not, a round corrected or deleted once the final is predicted, a
-- withdrawal at the second of the lock, one push within the limit and without a reason of health,
-- look-alike pseudos, a sabotage around the lock. Rolled back at the end.
begin;
select plan(53);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('a3087a30-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('b3087000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.e(p_slug text) returns uuid language sql stable security definer as $$
  select id from public.events where slug = 'casse3087-' || p_slug
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function pg_temp.list(p_ns int[]) returns jsonb language sql immutable as $$
  select jsonb_agg(jsonb_build_object('athlete_id', pg_temp.a(n), 'season_best', '')) from unnest(p_ns) n
$$;
create function pg_temp.open(p_slug text) returns boolean language sql stable as $$
  select public.is_predictable(pg_temp.e(p_slug))
$$;
-- The sheet of a round: athletes in the order of their places.
create function pg_temp.sheet(p_slug text, p_order int[]) returns void language sql as $$
  select public.admin_set_performances(pg_temp.e(p_slug), (
    select coalesce(jsonb_agg(jsonb_build_object('athlete_id', pg_temp.a(x), 'status', 'ok', 'place', n)),
                    '[]'::jsonb)
    from unnest(p_order) with ordinality as o(x, n)))
$$;
grant execute on function pg_temp.p(int), pg_temp.a(int), pg_temp.e(text), pg_temp.act_as(int),
  pg_temp.list(int[]), pg_temp.open(text), pg_temp.sheet(text, int[]) to authenticated, anon;

-- 1 to 4 play, 9 is the admin.
insert into auth.users (id, email)
select pg_temp.p(n), 'casse3087-' || n || '@example.test' from unnest(array[1, 2, 3, 4, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  (pg_temp.p(1), 'Cassetour3087', now(), false), (pg_temp.p(2), 'Élan3087', now(), false),
  (pg_temp.p(3), 'Troisieme3087', now(), false), (pg_temp.p(4), 'Quatrieme3087', now(), false),
  (pg_temp.p(9), 'Casseadmin3087', now(), true);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.a(n), 'casse3087-' || n, 'Cassetour ' || n, 'FRA', 'F' from generate_series(1, 8) n;
insert into competitions (slug, name, starts_on, ends_on, odds_enabled)
select 'casse3087-' || s, 'Casse Tours ' || s, d - 1, d + 2, false
from unnest(array['a', 'b']) s, (select (now() at time zone 'Europe/Paris')::date as d) t;
-- The rounds ran; the finals are tomorrow. The other final of competition `a` is a men's one.
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, 'casse3087-' || x.slug, '100 m', x.gender, x.round, x.at, x.at
from (values ('a', 'h1', 'F', 'series', now() - interval '5 hours'),
             ('a', 'h2', 'F', 'series', now() - interval '4 hours'),
             ('a', 's1', 'F', 'semi', now() - interval '3 hours'),
             ('a', 's2', 'F', 'semi', now() - interval '2 hours'),
             ('a', 'f', 'F', 'final', now() + interval '1 day'),
             ('a', 'men', 'M', 'final', now() + interval '1 day'),
             ('b', 'other', 'F', 'final', now() + interval '1 day')) as x(comp, slug, gender, round, at)
join competitions c on c.slug = 'casse3087-' || x.comp;
insert into entries (event_id, athlete_id)
select pg_temp.e(x.slug), pg_temp.a(n)
from (values ('h1', 1, 4), ('h2', 5, 8), ('s1', 1, 3), ('s2', 5, 7), ('other', 1, 6)) as x(slug, lo, hi),
  lateral generate_series(x.lo, x.hi) n;
insert into entries (event_id, athlete_id)
select pg_temp.e('f'), pg_temp.a(n) from unnest(array[1, 2, 5, 6]) n;

-- 1. A final still closed, without the screens -----------------------------------------------------
set local role authenticated;
select pg_temp.act_as(1);
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (pg_temp.p(1), pg_temp.e('f'), pg_temp.a(1), pg_temp.a(2), pg_temp.a(5))$$,
  'FT001', null, 'a final waiting for its rounds takes no podium by a direct call');
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (pg_temp.p(1), pg_temp.e('h1'), pg_temp.a(1), pg_temp.a(2), pg_temp.a(3))$$,
  'P0001', null, 'nor does a heat');
update events set parent_id = null, status = 'finished', lock_at = now() + interval '1 day'
where slug like 'casse3087-%';
select is((select count(*)::int from events where slug like 'casse3087-%'
           and (parent_id is null and round = 'semi' or status = 'finished' and round = 'final')), 0,
  'a player unlinks no round and marks none as run');
select throws_ok($$select admin_set_next_round('casse3087-h1', 'casse3087-s1')$$,
  '42501', null, 'nor chooses the next one');
select throws_ok($$select promote_to_next_round(pg_temp.e('h1'), 3)$$,
  '42501', null, 'nor qualifies anybody');
select throws_ok($$select pg_temp.sheet('h1', '{1,2,3}')$$,
  '42501', null, 'nor sends the result of a round');
select throws_ok($$select private.rounds_before(pg_temp.e('f'))$$,
  '42501', null, 'nor calls the rule directly');

-- 2. Rounds linked where they should not -----------------------------------------------------------
select pg_temp.act_as(9);
select throws_ok($$select admin_set_next_round('casse3087-s1', 'casse3087-s1')$$,
  '22023', null, 'a round does not lead to itself');
select throws_ok($$select admin_set_next_round('casse3087-s1', 'casse3087-s2')$$,
  '22023', null, 'nor to a round of the same kind');
select throws_ok($$select admin_set_next_round('casse3087-s1', 'casse3087-h1')$$,
  '22023', null, 'nor to an earlier one');
select throws_ok($$select admin_set_next_round('casse3087-s1', 'casse3087-other')$$,
  '22023', null, 'nor to the final of another competition');
select throws_ok($$select admin_set_next_round('casse3087-s1', 'casse3087-men')$$,
  '22023', null, 'nor to the final of the men');
select throws_ok($$select admin_set_next_round('casse3087-f', 'casse3087-s1')$$,
  '22023', null, 'a final leads nowhere');
select throws_ok($$select admin_set_next_round('casse3087-s1', null)$$,
  '22023', null, 'and a link is not emptied by hand');
select admin_set_next_round('casse3087-h1', 'casse3087-s1');
select admin_set_next_round('casse3087-h2', 'casse3087-s2');

-- 3. A round corrected or deleted once the final is predicted -------------------------------------
select pg_temp.sheet('h1', '{1,2,3,4}');
select pg_temp.sheet('s1', '{1,2,3}');
select pg_temp.sheet('s2', '{5,6,7}');
select ok(not pg_temp.open('f'), 'both semi-finals run, a forgotten heat still keeps the final closed');
select pg_temp.sheet('h2', '{5,6,7,8}');
select ok(pg_temp.open('f'), 'the final opens with the last round');
select is(promote_to_next_round(pg_temp.e('s1'), 2), 0, 'qualifying twice adds nobody twice');

select pg_temp.act_as(1);
select lives_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (pg_temp.p(1), pg_temp.e('f'), pg_temp.a(1), pg_temp.a(2), pg_temp.a(5))$$,
  'a podium is saved');
select pg_temp.act_as(2);
insert into predictions (user_id, event_id, p1, p2, p3)
values (pg_temp.p(2), pg_temp.e('f'), pg_temp.a(6), pg_temp.a(1), pg_temp.a(5));
select pg_temp.act_as(9);
select pg_temp.sheet('s1', '{}');
select ok(not pg_temp.open('f'), 'the result of a semi-final taken off closes the final again');
select pg_temp.act_as(1);
select throws_ok($$update predictions set p1 = pg_temp.a(6) where event_id = pg_temp.e('f')$$,
  'FT001', null, 'the podium does not change meanwhile');
select is((select p1 from predictions where event_id = pg_temp.e('f') and user_id = pg_temp.p(1)),
  pg_temp.a(1), 'and is kept');
select pg_temp.act_as(9);
select throws_ok($$select admin_cancel_event('casse3087-s1', 'weather', null)$$,
  '22023', null, 'a round is not cancelled: one that is not run is deleted');
savepoint deleted;
select admin_delete_event('casse3087-s1');
select ok(pg_temp.open('f'), 'a semi-final deleted is waited for no more');
rollback to deleted;
select pg_temp.sheet('s1', '{3,1,2}');
select ok(pg_temp.open('f'), 'corrected, the final opens again');
select is((select count(*)::int from entries where event_id = pg_temp.e('f')), 4,
  'a correction alone changes nobody on the start list of the final');

-- 4. The second of the lock ------------------------------------------------------------------------
-- now() does not move in a transaction: an event locked « now » is at the exact second of its lock.
reset role;
update events set lock_at = now() where id = pg_temp.e('f');
set local role authenticated;
select pg_temp.act_as(9);
select throws_ok($$select set_start_list(pg_temp.e('f'), pg_temp.list('{2,5,6}'), array[pg_temp.a(1)])$$,
  '23503', null, 'at the second of the lock, a predicted athlete stays');
select pg_temp.act_as(1);
select throws_ok($$update predictions set p1 = pg_temp.a(6) where event_id = pg_temp.e('f')$$,
  'P0001', null, 'and a podium no longer changes');
reset role;
update events set lock_at = now() + interval '1 second' where id = pg_temp.e('f');
set local role authenticated;
select pg_temp.act_as(1);
delete from entries where event_id = pg_temp.e('f');
select is((select count(*)::int from entries where event_id = pg_temp.e('f')), 4,
  'a player takes nobody off the list directly');
select throws_ok($$select admin_import_start_list(pg_temp.e('f'), pg_temp.list('{2,5,6}'), '[]', array[pg_temp.a(1)])$$,
  '42501', null, 'nor by the import');
select pg_temp.act_as(9);
select throws_ok($$select set_start_list(pg_temp.e('f'), pg_temp.list('{2,5,6}'), null)$$,
  'FT141', null, 'a confirmation left empty confirms nobody');
select lives_ok($$select set_start_list(pg_temp.e('f'), pg_temp.list('{2,5,6}'), array[pg_temp.a(1)])$$,
  'a second before the lock, a confirmed athlete leaves');
reset role;
update events set lock_at = starts_at where id = pg_temp.e('f');
set local role authenticated;
select pg_temp.act_as(3);
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (pg_temp.p(3), pg_temp.e('f'), pg_temp.a(1), pg_temp.a(2), pg_temp.a(5))$$,
  '23503', null, 'the athlete gone is not picked by a direct call');
select throws_ok($$delete from entry_withdrawals where event_id = pg_temp.e('f')$$,
  '42501', null, 'and a player does not undo the withdrawal');

-- 5. The push --------------------------------------------------------------------------------------
reset role;
insert into push_subscriptions (user_id, endpoint, p256dh, auth)
select pg_temp.p(n), 'https://push.example.test/3087-' || n, 'key', 'auth' from generate_series(1, 2) n;
create function pg_temp.due() returns table (n int, payload jsonb, kept boolean) language sql as $$
  select right(user_id::text, 1)::int, payload, kept from private.push_judged()
  where kind = 'podium_gap' and user_id in (pg_temp.p(1), pg_temp.p(2)) order by 1
$$;
select is((select array_agg(n) from pg_temp.due() where kept), '{1,2}'::int[], 'both players are told');
select is((select array_agg(distinct k order by k) from pg_temp.due(), jsonb_object_keys(payload) k),
  '{athletes,event}'::text[], 'the push holds the athletes and the final');
select is((select array_agg(distinct k order by k)
           from pg_temp.due(), jsonb_array_elements(payload -> 'athletes') x, jsonb_object_keys(x) k),
  '{name,reason}'::text[], 'of an athlete, only the name and the reason');
select is((select count(*)::int from pg_temp.due(), jsonb_array_elements(payload -> 'athletes') x
           where x ->> 'reason' not in ('withdrawn', 'not_qualified')), 0, 'never a reason of health');

-- A second final with a hole, and two pushes already sent today: one place is left.
insert into predictions (user_id, event_id, p1, p2, p3)
values (pg_temp.p(1), pg_temp.e('other'), pg_temp.a(1), pg_temp.a(2), pg_temp.a(5));
set local role authenticated;
select pg_temp.act_as(9);
select set_start_list(pg_temp.e('other'), pg_temp.list('{1,5,6}'), array[pg_temp.a(2)]);
reset role;
insert into reminder_log (user_id, kind, evening, ref)
select pg_temp.p(1), 'trophy', (now() at time zone 'Europe/Paris')::date, 'x' || n from generate_series(1, 2) n;
select is((select count(*) filter (where kept)::int from pg_temp.due() where n = 1), 1,
  'two holes and two pushes sent today: only one more goes');
insert into reminder_settings (user_id, forgotten) values (pg_temp.p(1), false)
on conflict (user_id) do update set forgotten = false;
select is((select array_agg(n) from pg_temp.due()), '{2}'::int[], 'switched off, none');
select private.reminder_mark_sent(jsonb_build_array(jsonb_build_object('user_id', pg_temp.p(2),
  'kind', 'podium_gap', 'evening', (now() at time zone 'Europe/Paris')::date, 'ref', pg_temp.e('f'))));
set local role authenticated;
select set_start_list(pg_temp.e('f'), pg_temp.list('{1,2,5,6}'));
select set_start_list(pg_temp.e('f'), pg_temp.list('{2,5,6}'), array[pg_temp.a(1)]);
reset role;
select is_empty($$select * from pg_temp.due()$$, 'an athlete put back then taken off again is not told twice');

-- 6. Look-alike pseudos, by a direct call ----------------------------------------------------------
create function pg_temp.becomes(n int, p_pseudo text) returns void language sql as $$
  update public.profiles set pseudo = p_pseudo where id = pg_temp.p(n)
$$;
grant execute on function pg_temp.becomes(int, text) to authenticated;
set local role authenticated;
select pg_temp.act_as(3);
select throws_ok(format('select pg_temp.becomes(3, %L)', x), '23505', null, 'taken: ' || x)
from unnest(array['elan3087', 'ÉLAN.3087', 'Él-an 30_87']) x;
select throws_ok($$select pg_temp.becomes(3, U&'\0415lan3087')$$, 'FT013', null,
  'a letter of another alphabet is refused');
select throws_ok($$select pg_temp.becomes(3, U&'\FF25lan3087')$$, 'FT013', null, 'a full-width one too');
select throws_ok($$select pg_temp.becomes(3, U&'Elan\200B3087')$$, 'FT013', null, 'and an invisible one');
select pg_temp.act_as(2);
select lives_ok($$select pg_temp.becomes(2, 'elan 3087')$$, 'players write their own pseudo otherwise');
reset role;

-- 7. A sabotage around the lock --------------------------------------------------------------------
insert into leagues (id, name, owner_id, created_at)
values (pg_temp.p(0), 'Casse 3087', pg_temp.p(1), now() - interval '2 days');
insert into league_members (league_id, user_id) select pg_temp.p(0), pg_temp.p(n) from generate_series(1, 4) n;
update league_memberships set joined_at = now() - interval '2 days' where league_id = pg_temp.p(0);
insert into league_competitions (league_id, competition_id, added_at)
select pg_temp.p(0), id, now() - interval '2 days' from competitions where slug = 'casse3087-a';
insert into league_jokers (league_id, kind) values (pg_temp.p(0), 'sabotage') on conflict do nothing;
insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, played_at)
select pg_temp.p(0), pg_temp.p(n), pg_temp.e('f'), 'sabotage', pg_temp.p(1), now() - n * interval '1 minute'
from unnest(array[2, 3, 4]) n;
create function pg_temp.down() returns int[] language sql as $$
  select array_agg(right(user_id::text, 1)::int order by user_id) from league_joker_plays
  where league_id = pg_temp.p(0)
$$;
select pg_temp.act_as(2);
select leave_league(pg_temp.p(0));
select is(pg_temp.down(), '{3,4}'::int[], 'gone before the lock: the card is off');
select rejoin_league(pg_temp.p(0));
select is(pg_temp.down(), '{3,4}'::int[], 'back at once: it does not go down again');
update events set lock_at = now() where id = pg_temp.e('f');
select pg_temp.act_as(4);
select leave_league(pg_temp.p(0));
select is(pg_temp.down(), '{3,4}'::int[], 'gone at the second of the lock: the card stays');
select ok(not private.joker_given_back(pg_temp.p(0), pg_temp.p(4), pg_temp.e('f'), 'sabotage'),
  'the first card put down hits');
select ok(private.joker_given_back(pg_temp.p(0), pg_temp.p(3), pg_temp.e('f'), 'sabotage'),
  'the next one on the same target goes back to the hand');
select pg_temp.act_as(3);
select throws_ok($$select play_league_joker(pg_temp.p(0), pg_temp.e('f'), 'sabotage', pg_temp.p(1))$$,
  'FT043', null, 'no card goes down at the second of the lock');

select * from finish();
rollback;
