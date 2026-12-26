-- pgTAP (#2628): the suggested Manager prices follow the count the admin typed on the athlete page.
-- A count set back to zero wins over the competition of the game of that season and level, a
-- correction made during a season reads the same once it is over, and a season to come does not
-- count. Rolled back at the end.
begin;
select plan(20);

insert into auth.users (id, email) values
  ('dede2628-0000-0000-0000-000000000001', 'corrected-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('dede2628-0000-0000-0000-000000000001', 'Admin Corrige', now(), true);

insert into athletes (id, slug, name, country_code, gender)
select ('dede2628-0000-0000-0000-0000000000' || v.n)::uuid, 'corrected-' || v.slug,
       'Fictive ' || v.slug, 'FRA', 'F'
from (values ('a1', 'twice'), ('a2', 'to-come'), ('a3', 'untouched'), ('a4', 'game-only'),
             ('a5', 'zero-now'), ('a6', 'one-of-two'), ('a7', 'added-now'), ('a8', 'back'),
             ('a9', 'other-level'), ('b1', 'no-race'), ('b2', 'kept')) v(n, slug);
create temp table yr as select season_of(private.paris_today()) as now;
grant select on yr to authenticated;

-- c1 and c2: a Diamond League and a championship of last season. c3 to c5: this season.
insert into competitions (id, slug, name, starts_on, ends_on, race_level, is_draft)
select ('dede2628-0000-0000-0000-0000000000' || v.n)::uuid, 'corrected-' || v.n, 'Corrected ' || v.n,
       make_date(yr.now + v.shift, 6, 1), make_date(yr.now + v.shift, 6, 1), v.lvl, false
from yr, (values ('c1', -1, 'diamond_league'), ('c2', -1, 'championship'),
                 ('c3', 0, 'diamond_league'), ('c4', 0, 'diamond_league'),
                 ('c5', 0, 'diamond_league')) v(n, shift, lvl);
insert into competition_athletes (competition_id, athlete_id)
select ('dede2628-0000-0000-0000-0000000000' || v.c)::uuid,
       ('dede2628-0000-0000-0000-0000000000' || v.a)::uuid
from (values ('c1', 'a1'), ('c1', 'a3'), ('c1', 'a4'), ('c3', 'a5'), ('c3', 'a6'), ('c4', 'a6'),
             ('c3', 'a8'), ('c1', 'a9'), ('c2', 'a9')) v(c, a);
-- The Diamond League of last season, imported as a meeting too.
insert into race_history_meetings (id, name, held_on, race_level, source_kind)
select 'dede2628-0000-0000-0000-0000000000e1', 'Corrected c1', make_date(now - 1, 6, 1),
       'diamond_league', 'results' from yr;
insert into race_history_entries (meeting_id, athlete_id, event) values
  ('dede2628-0000-0000-0000-0000000000e1', 'dede2628-0000-0000-0000-0000000000a1', '100m Women');

create function pg_temp.eligible(p_slug text) returns boolean language sql as $$
  select exists (select 1 from admin_manager_price_eligible_athletes() e
                 join athletes a on a.id = e.athlete_id where a.slug = 'corrected-' || p_slug)
$$;
create function pg_temp.set_count(p_id text, p_shift int, p_level text, p_count int) returns void
language sql as $$
  select admin_set_athlete_race_count(('dede2628-0000-0000-0000-0000000000' || p_id)::uuid,
                                      now + p_shift, p_level, p_count) from yr
$$;
create function pg_temp.sheet(p_id text, p_shift int, p_level text) returns int language sql as $$
  select greatest(0, c.history + c.game + c.adjustment)
  from yr, athlete_race_counts(('dede2628-0000-0000-0000-0000000000' || p_id)::uuid) c
  where c.season = yr.now + p_shift and c.race_level = p_level
$$;
grant execute on function pg_temp.eligible(text), pg_temp.set_count(text, int, text, int),
  pg_temp.sheet(text, int, text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"dede2628-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- A season that is over.
select ok(pg_temp.eligible('twice'), 'a Diamond League of last season makes eligible');
select pg_temp.set_count('a1', -1, 'diamond_league', 0);
select is(pg_temp.sheet('a1', -1, 'diamond_league'), 0, 'the athlete page shows zero');
select ok(not pg_temp.eligible('twice'),
  'a count set to zero wins over the same meeting, both imported and in the game');
select is((select updated from admin_apply_manager_prices(
    '[{"athlete":"dede2628-0000-0000-0000-0000000000a1","price":9}]')), 0,
  'and the bulk apply writes no price');
select ok(pg_temp.eligible('untouched'),
  'a competition of the game of last season still counts without a correction');
select pg_temp.set_count('a4', -1, 'diamond_league', 0);
select ok(not pg_temp.eligible('game-only'),
  'zero is kept even when the page, blind to the game of last season, already counted zero');
select pg_temp.set_count('a9', -1, 'diamond_league', 0);
select ok(pg_temp.eligible('other-level'), 'a level set to zero leaves the other levels alone');
select pg_temp.set_count('b1', -1, 'diamond_league', 0);
select is((select count(*)::int from athlete_race_adjustments
           where athlete_id = 'dede2628-0000-0000-0000-0000000000b1'), 0,
  'zero for an athlete without a race leaves no correction');

-- A season to come.
select admin_set_athlete_race_count('dede2628-0000-0000-0000-0000000000a2', 2100, 'championship', 1);
select ok(not pg_temp.eligible('to-come'), 'a correction in 2100 does not make eligible');
select pg_temp.set_count('a2', 1, 'championship', 1);
select ok(not pg_temp.eligible('to-come'), 'nor one of next season');

-- The current season.
select pg_temp.set_count('a5', 0, 'diamond_league', 0);
select pg_temp.set_count('a6', 0, 'diamond_league', 1);
select pg_temp.set_count('a7', 0, 'tour_gold', 1);
select pg_temp.set_count('a8', 0, 'diamond_league', 0);
select ok(not pg_temp.eligible('zero-now'), 'a count set to zero this season is not eligible');
select ok(pg_temp.eligible('one-of-two'), 'one race left out of two is');
select ok(pg_temp.eligible('added-now'), 'a race added by the admin this season is');
reset role;
insert into competition_athletes (competition_id, athlete_id) values
  ('dede2628-0000-0000-0000-0000000000c5', 'dede2628-0000-0000-0000-0000000000a8');
set local role authenticated;
select ok(pg_temp.eligible('back'), 'so is a new Diamond League after the count set to zero');

-- The same corrections once that season is over: everything of this season moves back a year.
reset role;
update competitions set starts_on = starts_on - interval '1 year', ends_on = ends_on - interval '1 year'
where id in ('dede2628-0000-0000-0000-0000000000c3', 'dede2628-0000-0000-0000-0000000000c4',
             'dede2628-0000-0000-0000-0000000000c5');
update athlete_race_adjustments set season = season - 1
where season = (select now from yr)
  and athlete_id::text like 'dede2628-%';
set local role authenticated;
select ok(not pg_temp.eligible('zero-now'), 'once the season is over, zero stays zero');
select ok(pg_temp.eligible('one-of-two'), 'one race left out of two still counts');
select ok(pg_temp.eligible('added-now'), 'so does the race added by the admin');
select ok(pg_temp.eligible('back'), 'and the Diamond League entered after the correction');

-- A merge keeps what the admin typed for the duplicate.
select admin_merge_athlete('dede2628-0000-0000-0000-0000000000a1',
                           'dede2628-0000-0000-0000-0000000000b2');
select ok(not pg_temp.eligible('kept'), 'a merge keeps the count set to zero');

-- The admin changes their mind.
select pg_temp.set_count('a4', -1, 'diamond_league', 1);
select ok(pg_temp.eligible('game-only'), 'a count set back to one makes eligible again');

select * from finish();
rollback;
