-- pgTAP: a card aimed at another player no longer counts once its author is gone before the lock
-- (#3099). One league: player 1 created it, 2, 7 and 8 are the targets, 20 is the admin. Event 1 is
-- tomorrow, event 2 locked an hour ago, event 3 is tomorrow. On event 1: 3 then 4 on target 2, 5 on
-- 7, 6, 11 and 12 on 8. On event 2: 13 on 2, 6 on 8, 14 on 1.
-- Then the Manager: 6 has a false start on a matchday to come, 15 on a locked one. Rolled back.
begin;
select plan(20);

create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c3099000-0000-0000-000' || p_kind || '-' || lpad(p_n::text, 12, '0'))::uuid
$$;
insert into auth.users (id, email)
select pg_temp.id('0', n), 'departed3099-' || n || '@example.test'
from generate_series(1, 20) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id('0', n), 'Departed3099 ' || n, now(), n = 20 from generate_series(1, 20) n;
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.id('1', 1), 'departed3099', 'Departed 3099', d, d + 2
from (select (now() at time zone 'Europe/Paris')::date as d) today;
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.id('2', n), pg_temp.id('1', 1), 'departed3099-e' || n, '100 m', 'F', 'final', at, at
from (values (1, now() + interval '1 day'), (2, now() - interval '1 hour'),
             (3, now() + interval '1 day')) as t(n, at);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.id('3', n), 'departed3099-' || n, 'Departed Athlete ' || n, 'FRA', 'F'
from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select pg_temp.id('2', e), pg_temp.id('3', a) from generate_series(1, 3) e, generate_series(1, 3) a;
insert into leagues (id, name, owner_id, created_at)
values (pg_temp.id('4', 1), 'Departed 3099', pg_temp.id('0', 1), now() - interval '2 days');
insert into league_members (league_id, user_id)
select pg_temp.id('4', 1), pg_temp.id('0', u) from generate_series(1, 15) u;
update league_memberships set joined_at = now() - interval '2 days'
where league_id = pg_temp.id('4', 1);
insert into league_competitions (league_id, competition_id, added_at)
values (pg_temp.id('4', 1), pg_temp.id('1', 1), now() - interval '2 days');
insert into league_jokers (league_id, kind) values (pg_temp.id('4', 1), 'sabotage')
on conflict do nothing;
alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.id('0', u), pg_temp.id('2', e), pg_temp.id('1', 1),
       pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 3)
from generate_series(1, 15) u, generate_series(1, 3) e;
alter table predictions enable trigger trg_prediction_lock;
insert into league_predictions (league_id, user_id, event_id)
select pg_temp.id('4', 1), user_id, event_id from predictions
where competition_id = pg_temp.id('1', 1)
on conflict do nothing;
insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, played_at)
select pg_temp.id('4', 1), pg_temp.id('0', u), pg_temp.id('2', e), 'sabotage',
       pg_temp.id('0', target), now() - interval '3 hours' + u * interval '1 minute'
from (values (3, 1, 2), (4, 1, 2), (5, 1, 7), (6, 1, 8), (11, 1, 8), (12, 1, 8),
             (13, 2, 2), (6, 2, 8), (14, 2, 1)) as t(u, e, target);
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
select 'https://push.example.test/3099-' || n, pg_temp.id('0', n), 'key', 'auth'
from unnest(array[2, 7]) n;

create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('0', p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function pg_temp.play(p_n int, p_event int, p_target int) returns void language sql as $$
  select pg_temp.act_as(p_n);
  select play_league_joker(pg_temp.id('4', 1), pg_temp.id('2', p_event), 'sabotage',
                           pg_temp.id('0', p_target));
$$;
-- The players whose card is down on an event.
create function pg_temp.down(p_event int) returns text language sql as $$
  select coalesce(string_agg(right(user_id::text, 2)::int::text, ' ' order by user_id), '')
  from league_joker_plays where event_id = pg_temp.id('2', p_event)
$$;

select is(pg_temp.down(1), '3 4 5 6 11 12', 'before: every card is down');

-- Leaving, and coming back before the lock --------------------------------------------------------
select pg_temp.act_as(3);
select leave_league(pg_temp.id('4', 1));
select is(pg_temp.down(1), '4 5 6 11 12', 'the card of a member who leaves before the lock is taken off');
select throws_ok(format('insert into league_joker_plays (league_id, user_id, event_id, kind, target_id)
  values (%L, %L, %L, ''sabotage'', %L)', pg_temp.id('4', 1), pg_temp.id('0', 3), pg_temp.id('2', 1),
  pg_temp.id('0', 2)), '42501', null, 'a card put down while its author leaves is refused');
select rejoin_league(pg_temp.id('4', 1));
select is(pg_temp.down(1), '4 5 6 11 12', 'the card does not go down again when its author comes back');
select lives_ok('select pg_temp.play(3, 3, 8)', 'the member who came back has the card in the hand');
select throws_ok('select pg_temp.play(3, 1, 8)', 'FT045', null, 'one card, not two');

-- Leaving after the lock ---------------------------------------------------------------------------
select pg_temp.act_as(13);
select leave_league(pg_temp.id('4', 1));
select is(pg_temp.down(2), '6 13 14', 'the card of a member who leaves after the lock stays');
select ok(not private.joker_given_back(pg_temp.id('4', 1), pg_temp.id('0', 13), pg_temp.id('2', 2),
                                       'sabotage'), 'and it still hits its target');

-- Removed, suspended, account deleted --------------------------------------------------------------
select pg_temp.act_as(1);
select remove_league_member(pg_temp.id('4', 1), pg_temp.id('0', 5));
select is(pg_temp.down(1), '4 6 11 12', 'the card of a member removed before the lock is taken off');

select pg_temp.act_as(20);
select admin_suspend_player(pg_temp.id('0', 11), '7_days', 'Test');
select is(pg_temp.down(1), '4 6 11 12', 'a suspension of 7 days keeps the card');
select pg_temp.act_as(11);
select lives_ok($$select leave_league(pg_temp.id('4', 1))$$, 'a suspended player still leaves');
select is(pg_temp.down(1), '4 6 12', 'and their card is taken off');

-- The Manager, before player 6 is suspended for good: a card on a matchday to come and on another
-- one a card that touches nobody else; player 15 has theirs on a locked matchday.
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.id('1', n), 'departed3099-m' || n, 'Departed Matchday ' || n, d + days, d + days
from (select (now() at time zone 'Europe/Paris')::date as d) today,
     (values (2, 3), (3, 0), (4, 5)) as t(n, days);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.id('1', n), 'departed3099-m' || n, '100 m', 'F', at, at
from (values (2, now() + interval '3 days'), (3, now() - interval '1 hour'),
             (4, now() + interval '5 days')) as t(n, at);
insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at,
                             mercato_closed_at)
values (pg_temp.id('5', 1), 'Departed 3099', pg_temp.id('0', 6), '{}',
        array[pg_temp.id('1', 2), pg_temp.id('1', 3), pg_temp.id('1', 4)],
        now() - interval '3 days', now() - interval '1 day');
insert into manager_members (league_id, user_id)
select pg_temp.id('5', 1), pg_temp.id('0', n) from unnest(array[6, 15]) n;
insert into manager_league_jokers (league_id, kind)
select pg_temp.id('5', 1), k from unnest(array['false_start', 'captain']) k
on conflict do nothing;
insert into manager_joker_plays (league_id, user_id, competition_id, kind, athlete_id)
select pg_temp.id('5', 1), pg_temp.id('0', u), pg_temp.id('1', c), k, pg_temp.id('3', 1)
from (values (6, 2, 'false_start'), (6, 4, 'captain'), (15, 3, 'false_start')) as t(u, c, k);

select pg_temp.act_as(20);
select admin_suspend_player(pg_temp.id('0', 6), 'for_good', 'Test');
select admin_suspend_player(pg_temp.id('0', 15), 'for_good', 'Test');
select is(pg_temp.down(1), '4 12', 'the card of a player suspended for good before the lock is taken off');
select is(pg_temp.down(2), '6 13 14', 'suspended after the lock, their card stays');
select is((select string_agg(right(user_id::text, 2)::int || ':' || kind, ' ' order by user_id, kind)
           from manager_joker_plays where league_id = pg_temp.id('5', 1)),
          '6:captain 15:false_start',
          'in the Manager, only the false start of a matchday to come is taken off');

select private.delete_account(pg_temp.id('0', 12));
select is(pg_temp.down(1), '4', 'the card goes with a deleted account');

-- At the lock --------------------------------------------------------------------------------------
update events set starts_at = now() - interval '1 minute', lock_at = now() - interval '1 minute'
where id = pg_temp.id('2', 1);
select ok(not private.joker_given_back(pg_temp.id('4', 1), pg_temp.id('0', 4), pg_temp.id('2', 1),
                                       'sabotage'),
          'the sabotage of a member still there, put down second, hits');
select is((select string_agg(ref, ' ' order by ref) from private.sabotaged_due()
           where ref like pg_temp.id('4', 1) || ':' || pg_temp.id('2', 1) || ':%'),
          pg_temp.id('4', 1) || ':' || pg_temp.id('2', 1) || ':' || pg_temp.id('0', 2),
          'only the target of a card still down is told');

-- A final put off after its lock -------------------------------------------------------------------
update events set starts_at = now() + interval '1 day', lock_at = now() + interval '1 day'
where id = pg_temp.id('2', 2);
select is(pg_temp.down(2), '14', 'open again, it loses the cards of the authors gone meanwhile');

select ok(not has_function_privilege('authenticated',
            'private.void_departed_cards(uuid, uuid, uuid)', 'execute')
          and not has_function_privilege('anon',
            'private.void_departed_cards(uuid, uuid, uuid)', 'execute'),
          'nobody takes cards off by a direct call');

select * from finish();
rollback;
