-- pgTAP: restoring a cancelled final never leaves a player two sabotages (#2768). Players 1 to 7 of
-- one league, 9 the admin. Event 1 is locked, events 2 and 3 are tomorrow. On event 1:
--   target 5: players 1, 2, then 3; 2 and 3 missed and played theirs again on event 2;
--   target 6: players 4, then 5; 5 missed and played theirs again on event 2;
--   target 1: players 6, then 7; 7 missed and kept the card in the hand.
-- Event 1 cancelled, players 1 and 6 play theirs again on event 3. Rolled back at the end.
begin;
select plan(7);

create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c2768000-0000-0000-000' || p_kind || '-00000000000' || p_n)::uuid
$$;
insert into auth.users (id, email)
select pg_temp.id('0', n), 'restored2768-' || n || '@example.test'
from unnest(array[1, 2, 3, 4, 5, 6, 7, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id('0', n), 'Restored2768 ' || n, now(), n = 9
from unnest(array[1, 2, 3, 4, 5, 6, 7, 9]) n;
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.id('1', 1), 'restored2768', 'Restored 2768', d, d + 2
from (select (now() at time zone 'Europe/Paris')::date as d) today;
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.id('2', n), pg_temp.id('1', 1), 'restored2768-e' || n, '100 m', 'F', 'final', at, at
from (values (1, now()), (2, now() + interval '1 day'), (3, now() + interval '1 day')) as t(n, at);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.id('3', n), 'restored2768-' || n, 'Restored Athlete ' || n, 'FRA', 'F'
from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select pg_temp.id('2', e), pg_temp.id('3', a) from generate_series(1, 3) e, generate_series(1, 3) a;
insert into leagues (id, name, owner_id, created_at)
values (pg_temp.id('4', 1), 'Restored 2768', pg_temp.id('0', 1), now() - interval '2 days');
insert into league_members (league_id, user_id)
select pg_temp.id('4', 1), pg_temp.id('0', u) from generate_series(1, 7) u;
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
from generate_series(1, 7) u, generate_series(1, 3) e;
alter table predictions enable trigger trg_prediction_lock;
insert into league_predictions (league_id, user_id, event_id)
select pg_temp.id('4', 1), user_id, event_id from predictions
where competition_id = pg_temp.id('1', 1)
on conflict do nothing;
insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, played_at)
select pg_temp.id('4', 1), pg_temp.id('0', u), pg_temp.id('2', 1), 'sabotage', pg_temp.id('0', target),
       now() - interval '1 hour' + u * interval '1 minute'
from (values (1, 5), (2, 5), (3, 5), (4, 6), (5, 6), (6, 1), (7, 1)) as t(u, target);

create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('0', p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function pg_temp.sabotage(p_n int, p_event int, p_target int) returns void language sql as $$
  select pg_temp.act_as(p_n);
  select play_league_joker(pg_temp.id('4', 1), pg_temp.id('2', p_event), 'sabotage',
                           pg_temp.id('0', p_target));
$$;
-- The sabotages of a player, as the admin reads them: « event:back in the hand ».
create function pg_temp.sabotages(p_n int) returns text[] language sql as $$
  select coalesce(array_agg(right(event_id::text, 1) || ':' || missed order by event_id), '{}')
  from league_joker_plays_of(pg_temp.id('4', 1)) where user_id = pg_temp.id('0', p_n)
$$;
grant execute on function pg_temp.id(text, int), pg_temp.act_as(int),
  pg_temp.sabotage(int, int, int), pg_temp.sabotages(int) to authenticated;

set local role authenticated;
select pg_temp.sabotage(2, 2, 5);
select pg_temp.sabotage(3, 2, 6);
select pg_temp.sabotage(5, 2, 7);
select pg_temp.act_as(9);
select admin_cancel_event('restored2768-e1', 'weather');
select pg_temp.sabotage(1, 3, 5);
select pg_temp.sabotage(6, 3, 1);
select pg_temp.act_as(9);
select admin_restore_event('restored2768-e1');

select is(pg_temp.sabotages(1), array['3:false'], 'a sabotage played again elsewhere stays there');
select is(pg_temp.sabotages(2), array['2:false'],
  'the next one on the same target, played again too, does not come back to life');
select is(pg_temp.sabotages(3), array['2:false'], 'nor the one after it');
select is(pg_temp.sabotages(4), array['1:false'], 'a sabotage not played again goes down again');
select is(pg_temp.sabotages(5), array['1:true', '2:false'],
  '…and the one it beat still missed, its card played elsewhere');
select is(pg_temp.sabotages(6), array['3:false'], 'the first on the last target is elsewhere');
select is(pg_temp.sabotages(7), array['1:false'],
  '…so the second hits: its card was never played again');

select * from finish();
rollback;
