-- pgTAP (#2640): a race known both ways, as a competition of the game and as an imported meeting
-- of the same level held on one of its days, is one race for the athlete page, the suggested
-- Manager prices and the participation. A count the admin set to zero stays at zero whichever way
-- the race comes back, during the season and once it is over. Rolled back at the end.
begin;
select plan(24);

insert into auth.users (id, email) values
  ('dede2640-0000-0000-0000-000000000001', 'same-race-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('dede2640-0000-0000-0000-000000000001', 'Admin Meme Course', now(), true);

insert into athletes (id, slug, name, country_code, gender)
select ('dede2640-0000-0000-0000-0000000000' || v.n)::uuid, 'same-race-' || v.slug,
       'Fictive ' || v.slug, 'FRA', 'F'
from (values ('a1', 'game-first'), ('a2', 'import-first'), ('a3', 'another-race'),
             ('a4', 'uncorrected'), ('a5', 'other-day'), ('a6', 'other-level')) v(n, slug);
-- A discipline of its own: no other competition of the database is on its programme.
insert into disciplines (name, family, unit, lower_is_better, tolerance)
select 'Epreuve fictive 2640', family, unit, lower_is_better, tolerance from disciplines where name = '100 m';
insert into athlete_disciplines (athlete_id, discipline, is_primary) values
  ('dede2640-0000-0000-0000-0000000000a4', 'Epreuve fictive 2640', true);
create temp table yr as select season_of(private.paris_today()) as now;
grant select on yr to authenticated;

-- c1: a Diamond League over two days. c2: another one, a month later.
insert into competitions (id, slug, name, starts_on, ends_on, race_level, is_draft)
select ('dede2640-0000-0000-0000-0000000000' || v.n)::uuid, 'same-race-' || v.n,
       'Same race ' || v.n, make_date(yr.now, v.month, 1), make_date(yr.now, v.month, 2),
       'diamond_league', false
from yr, (values ('c1', 6), ('c2', 7)) v(n, month);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select 'dede2640-0000-0000-0000-0000000000c1', 'same-race-event', 'Epreuve fictive 2640', 'F',
       make_date(now, 6, 1) + interval '12 hours', make_date(now, 6, 1) + interval '11 hours'
from yr;

create function pg_temp.enter(p_competition text, p_athlete text) returns void
language sql security definer as $$
  insert into public.competition_athletes (competition_id, athlete_id)
  values (('dede2640-0000-0000-0000-0000000000' || p_competition)::uuid,
          ('dede2640-0000-0000-0000-0000000000' || p_athlete)::uuid)
$$;
create function pg_temp.import(p_name text, p_day int, p_level text, p_athletes text[]) returns void
language sql as $$
  select admin_save_race_meeting(null, p_name, make_date(now, 6, p_day), p_level, 'start_list',
    (select jsonb_agg(jsonb_build_object('athlete', 'dede2640-0000-0000-0000-0000000000' || a,
                                         'event', '100m Women')) from unnest(p_athletes) a), '[]')
  from yr
$$;
create function pg_temp.set_zero(p_athlete text) returns void language sql as $$
  select admin_set_athlete_race_count(('dede2640-0000-0000-0000-0000000000' || p_athlete)::uuid,
                                      now, 'diamond_league', 0) from yr
$$;
create function pg_temp.sheet(p_athlete text) returns int language sql as $$
  select coalesce(sum(greatest(0, c.history + c.game + c.adjustment)), 0)::int
  from athlete_race_counts(('dede2640-0000-0000-0000-0000000000' || p_athlete)::uuid) c
$$;
create function pg_temp.eligible(p_athlete text) returns boolean language sql as $$
  select exists (select 1 from admin_manager_price_eligible_athletes() e
                 where e.athlete_id = ('dede2640-0000-0000-0000-0000000000' || p_athlete)::uuid)
$$;
grant execute on function pg_temp.enter(text, text), pg_temp.import(text, int, text, text[]),
  pg_temp.set_zero(text), pg_temp.sheet(text), pg_temp.eligible(text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"dede2640-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- game-first: entered in the game, set to zero, then imported. import-first: the other way round.
select pg_temp.enter('c1', 'a1');
select pg_temp.set_zero('a1');
select pg_temp.set_zero('a3') from (select pg_temp.enter('c1', 'a3')) entered;
select pg_temp.enter('c1', 'a4');
select pg_temp.enter('c1', 'a5');
select pg_temp.enter('c1', 'a6');
select pg_temp.import('Same race first day', 1, 'diamond_league', '{a1,a3}');
select pg_temp.import('Same race last day', 2, 'diamond_league', '{a2,a4}');
select pg_temp.import('Same race other day', 3, 'diamond_league', '{a5}');
select pg_temp.import('Same race other level', 1, 'championship', '{a6}');
select pg_temp.set_zero('a2');
select pg_temp.enter('c1', 'a2');
select pg_temp.enter('c2', 'a3');

-- During the season.
select is(pg_temp.sheet('a1'), 0, 'a race imported after the zero leaves the page at zero');
select ok(not pg_temp.eligible('a1'), 'and the athlete out of the bulk prices');
select is(pg_temp.sheet('a2'), 0, 'a race entered in the game after the zero leaves it at zero');
select ok(not pg_temp.eligible('a2'), 'and the athlete out of the bulk prices');
select is(pg_temp.sheet('a3'), 1, 'another Diamond League after the zero counts one race');
select ok(pg_temp.eligible('a3'), 'and makes eligible again');
select is(pg_temp.sheet('a4'), 1, 'without a correction, a race known both ways counts once');
select ok(pg_temp.eligible('a4'), 'and makes eligible');
select is(pg_temp.sheet('a5'), 2, 'a meeting the day after the competition is another race');
select is(pg_temp.sheet('a6'), 2, 'so is a meeting of another level on the same day');
select is((select races || '/' || scheduled
           from admin_athlete_participation('dede2640-0000-0000-0000-0000000000a4')), '1/1',
  'the participation counts it once too, run and on the programme');
reset role;
select is((select sum(races)::int from private.athlete_participation_levels(null)
           where athlete_id = 'dede2640-0000-0000-0000-0000000000a4'), 1,
  'so does the participation of every athlete at once');
select ok(not has_table_privilege('anon', to_regclass('private.athlete_game_races'), 'select')
      and not has_table_privilege('authenticated', to_regclass('private.athlete_game_races'), 'select'),
  'the shared rule is not readable directly');

-- Once that season is over: everything moves back a year.
update competitions set starts_on = starts_on - interval '1 year', ends_on = ends_on - interval '1 year'
where id::text like 'dede2640-%';
update race_history_meetings set held_on = held_on - interval '1 year' where name like 'Same race%';
update athlete_race_adjustments set season = season - 1 where athlete_id::text like 'dede2640-%';
set local role authenticated;
select is(pg_temp.sheet('a1'), 0, 'season over, imported after the zero: the page shows zero');
select ok(not pg_temp.eligible('a1'), 'and the athlete is still out of the bulk prices');
select is(pg_temp.sheet('a2'), 0, 'season over, entered after the zero: the page shows zero');
select ok(not pg_temp.eligible('a2'), 'and the athlete is still out of the bulk prices');
select is((select updated from admin_apply_manager_prices(
    '[{"athlete":"dede2640-0000-0000-0000-0000000000a1","price":9},
      {"athlete":"dede2640-0000-0000-0000-0000000000a2","price":9}]')), 0,
  'the bulk apply writes no price for them');
select is((select count(*)::int from athletes where slug in ('same-race-game-first',
    'same-race-import-first') and manager_price is not null), 0, 'and they have none');
select ok(pg_temp.eligible('a3'), 'another Diamond League after the zero still makes eligible');
select is(pg_temp.sheet('a4'), 1, 'the uncorrected race still counts once');
select ok(pg_temp.eligible('a4'), 'and still makes eligible');

-- Imported once the season is over only: c2 comes back as a meeting.
select admin_save_race_meeting(null, 'Same race late', make_date(now - 1, 7, 1), 'diamond_league',
  'results', '[{"athlete":"dede2640-0000-0000-0000-0000000000a3","event":"100m Women"}]', '[]')
from yr;
select is(pg_temp.sheet('a3'), 1, 'the other race imported late shows on the page');
select ok(pg_temp.eligible('a3'), 'and the athlete stays eligible');

select * from finish();
rollback;
