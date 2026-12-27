-- pgTAP: a final reopened after « Couper partout » (#2551) gives back the cards of the stopped jokers,
-- in the prediction leagues and in the Manager. A final still locked keeps its cards and its points; a
-- joker simply turned off keeps its cards. Players: 1 and 2, admin: 9. Rolled back at the end.
begin;
select plan(15);

create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c2551000-0000-0000-000' || p_kind || '-00000000000' || p_n)::uuid
$$;
insert into auth.users (id, email)
select pg_temp.id('0', n), 'reopen2551-' || n || '@example.test' from unnest(array[1, 2, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id('0', n), 'Reopen2551 ' || n, now(), n = 9 from unnest(array[1, 2, 9]) n;

-- Competitions, all under way: 1 is put off, 2 stays, 3 loses its locked final (another is open),
-- 4 and 5 have no event: their matchday locks on their first day.
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.id('1', n), 'reopen2551-' || n, 'Reopen 2551 ' || n, current_date - 1, current_date + 9
from generate_series(1, 5) n;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.id('2', n), pg_temp.id('1', c), 'reopen2551-e' || n, '100 m', 'F', at, at
from (values (1, 1, now() - interval '1 hour'), (2, 2, now() - interval '1 hour'),
             (3, 3, now() - interval '1 hour'), (4, 3, now() + interval '1 day')) t(n, c, at);

-- A prediction league: « Double » of 1 on the final put off, of 2 on the one that stays (with
-- points), and « Filet » of 2 on the one put off.
insert into leagues (id, name, owner_id, created_at)
values (pg_temp.id('3', 1), 'Reopen 2551', pg_temp.id('0', 1), now() - interval '2 days');
insert into league_members (league_id, user_id, joined_at)
select pg_temp.id('3', 1), pg_temp.id('0', u), now() - interval '2 days' from generate_series(1, 2) u
on conflict (league_id, user_id) do update set joined_at = excluded.joined_at;
insert into league_competitions (league_id, competition_id, added_at)
select pg_temp.id('3', 1), pg_temp.id('1', n), now() - interval '2 days' from generate_series(1, 2) n;
insert into league_predictions (league_id, user_id, event_id)
values (pg_temp.id('3', 1), pg_temp.id('0', 2), pg_temp.id('2', 2));
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
values (pg_temp.id('0', 2), pg_temp.id('1', 2), pg_temp.id('2', 2), 'prediction', 7, 'podium',
        '{"jokers": {"double": 14}}');
insert into league_joker_plays (league_id, user_id, event_id, kind) values
  (pg_temp.id('3', 1), pg_temp.id('0', 1), pg_temp.id('2', 1), 'double'),
  (pg_temp.id('3', 1), pg_temp.id('0', 2), pg_temp.id('2', 2), 'double'),
  (pg_temp.id('3', 1), pg_temp.id('0', 2), pg_temp.id('2', 1), 'safety_net');

-- Manager leagues, « Scout » once on each matchday, and « Coaching » on the one put off.
insert into manager_leagues (id, name, owner_id, rules, competition_ids)
select pg_temp.id('4', l), 'Reopen 2551 ' || l, pg_temp.id('0', 1), '{}',
       array(select pg_temp.id('1', n) from generate_series(1, 5) n)
from generate_series(1, 3) l;
insert into manager_members (league_id, user_id)
select pg_temp.id('4', l), pg_temp.id('0', u) from generate_series(1, 3) l, generate_series(1, 2) u;
insert into manager_joker_plays (league_id, user_id, competition_id, kind) values
  (pg_temp.id('4', 1), pg_temp.id('0', 1), pg_temp.id('1', 1), 'scout'),
  (pg_temp.id('4', 1), pg_temp.id('0', 2), pg_temp.id('1', 2), 'scout'),
  (pg_temp.id('4', 2), pg_temp.id('0', 1), pg_temp.id('1', 3), 'scout'),
  (pg_temp.id('4', 2), pg_temp.id('0', 2), pg_temp.id('1', 4), 'scout'),
  (pg_temp.id('4', 3), pg_temp.id('0', 1), pg_temp.id('1', 5), 'scout'),
  (pg_temp.id('4', 1), pg_temp.id('0', 2), pg_temp.id('1', 1), 'coaching');

-- The competitions where a card of a joker is still down.
create function pg_temp.cards(p_kind text) returns int[] language sql security definer as $$
  select coalesce(array_agg(n order by n), '{}') from (
    select right(e.competition_id::text, 1)::int as n
    from league_joker_plays p join events e on e.id = p.event_id
    where p.kind = p_kind and p.league_id = pg_temp.id('3', 1)
    union all
    select right(competition_id::text, 1)::int from manager_joker_plays
    where kind = p_kind and league_id in (select pg_temp.id('4', l) from generate_series(1, 3) l)) x
$$;
create function pg_temp.let_the_stops_come() returns void language sql security definer as
  $$update joker_cuts set cut_at = now() where done_at is null$$;
grant execute on function pg_temp.id(text, int), pg_temp.cards(text), pg_temp.let_the_stops_come()
  to authenticated;

-- « Double » and « Scout » are stopped everywhere, « Filet » and « Coaching » simply turned off.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('0', 9),
  'role', 'authenticated', 'aal', 'aal2')::text, true);
select admin_cut_joker('predictions', 'double', 'bug', 'Double retiré', 'Un bug');
select admin_cut_joker('manager', 'scout', 'bug', 'Scout retiré', 'Un bug');
select pg_temp.let_the_stops_come();
select is((select count(*) from admin_joker_cuts() c where admin_finish_joker_cut(c.id)), 2::bigint,
  'two jokers are stopped');
select set_joker_active('predictions', 'safety_net', false);
select set_joker_active('manager', 'coaching', false);
select is(pg_temp.cards('double'), array[1, 2], 'the stop leaves the cards of the locked finals');
select is(pg_temp.cards('scout'), array[1, 2, 3, 4, 5], 'Manager: so it does');

-- Moved, but still locked: nothing goes back.
select admin_update_event('reopen2551-e1', 'final', now() + interval '1 day', now() + interval '1 day',
                          false, 'Pluie');
select is(pg_temp.cards('double'), array[1, 2], 'a final moved but still locked keeps its card');

select lives_ok($$select admin_update_event('reopen2551-e1', 'final', now() + interval '1 day',
  now() + interval '1 day', true, 'Reportée')$$, 'the final is put off and reopened');
select is(pg_temp.cards('double'), array[2],
  'its card of the stopped joker goes back, the final still locked keeps its own');
select is(pg_temp.cards('scout'), array[2, 3, 4, 5],
  'Manager: the card of the reopened matchday goes back, the others stay');
select is(pg_temp.cards('safety_net'), array[1], 'a joker simply turned off keeps its card');
select is(pg_temp.cards('coaching'), array[1], 'Manager: so it does');
select results_eq($$select kind, cards from admin_joker_cuts() order by kind$$,
  $$values ('double', 1), ('scout', 1)$$, 'the page of each joker counts the card given back');
reset role;
select is((select points from private.league_member_points(pg_temp.id('3', 1))
           where user_id = pg_temp.id('0', 2)), 14::bigint, 'the points of the locked card stay');

-- The other ways a matchday of the Manager opens again.
delete from events where id = pg_temp.id('2', 3);
select is(pg_temp.cards('scout'), array[2, 4, 5], 'Manager: its only locked final is deleted');
update competitions set starts_on = current_date + 3 where id = pg_temp.id('1', 4);
select is(pg_temp.cards('scout'), array[2, 5], 'Manager: a competition without events is put off');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
values (pg_temp.id('2', 5), pg_temp.id('1', 5), 'reopen2551-e5', '100 m', 'F',
        now() + interval '1 day', now() + interval '1 day');
select is(pg_temp.cards('scout'), array[2], 'Manager: its first final is added, still to come');
select is(has_function_privilege('authenticated', 'private.give_back_joker_cards(text, text)', 'execute')
          or has_function_privilege('authenticated', 'private.give_back_reopened_cards()', 'execute'),
  false, 'a player calls none of the functions behind it');

select * from finish();
rollback;
