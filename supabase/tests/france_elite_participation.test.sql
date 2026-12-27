-- pgTAP (#2519): a French championship (race level france_elite) is on the programme of the French
-- athletes, and of a foreign athlete only when they ran it. Adding one changes neither the
-- participation nor the suggested Manager price of the other foreign athletes, which the price
-- reads through admin_athlete_participation. The Athletes view stays quick with 1,600 athletes.
-- Rolled back at the end.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('dede2519-0000-0000-0000-000000000001', 'admin-elite@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('dede2519-0000-0000-0000-000000000001', 'Admin Elite', now());
update profiles set is_admin = true where id = 'dede2519-0000-0000-0000-000000000001';

-- Women of the 100 m: two French, a foreigner who never runs in France, one who does, one whose
-- races the admin corrects.
insert into athletes (id, slug, name, country_code, gender, manager_price) values
  ('dede2519-0000-0000-0000-0000000000a1', 'fictelite-une', 'Fictelite Une', 'FRA', 'F', 30),
  ('dede2519-0000-0000-0000-0000000000a2', 'fictelite-deux', 'Fictelite Deux', 'FRA', 'F', 20),
  ('dede2519-0000-0000-0000-0000000000a3', 'fictelite-usa', 'Fictelite Usa', 'USA', 'F', 25),
  ('dede2519-0000-0000-0000-0000000000a4', 'fictelite-bel', 'Fictelite Bel', 'BEL', 'F', 15),
  ('dede2519-0000-0000-0000-0000000000a5', 'fictelite-sui', 'Fictelite Sui', 'SUI', 'F', 10);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select id, '100 m', true from athletes where slug like 'fictelite-%';

create temp table yr as select season_of(private.paris_today()) as now, private.reference_season() as ref;
grant select on yr to anon, authenticated;

-- A Diamond League meeting of the last season, run by all five.
insert into race_history_meetings (id, name, held_on, race_level, source_kind)
select 'dede2519-0000-0000-0000-0000000000e1', 'Meeting fictif DL', make_date(now - 1, 6, 1),
       'diamond_league', 'results' from yr;
insert into race_history_entries (meeting_id, athlete_id, event)
select 'dede2519-0000-0000-0000-0000000000e1', id, '100m Women'
from athletes where slug like 'fictelite-%';

select set_config('request.jwt.claims',
  '{"sub":"dede2519-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
create temp table before_elite as
select p.* from athletes a cross join lateral admin_athlete_participation(a.id) p
where a.slug = 'fictelite-usa';

-- Two France Élite of the last season, indoor and outdoor: Une and Bel ran the outdoor one, Deux
-- the indoor one.
insert into race_history_meetings (id, name, held_on, race_level, source_kind)
select v.id::uuid, v.name, make_date(now - 1, v.month, 20), 'france_elite', 'results'
from yr, (values ('dede2519-0000-0000-0000-0000000000e2', 'France Élite fictif', 7),
                 ('dede2519-0000-0000-0000-0000000000e3', 'France Élite en salle fictif', 2))
  v (id, name, month);
insert into race_history_entries (meeting_id, athlete_id, event) values
  ('dede2519-0000-0000-0000-0000000000e2', 'dede2519-0000-0000-0000-0000000000a1', '100m Women'),
  ('dede2519-0000-0000-0000-0000000000e2', 'dede2519-0000-0000-0000-0000000000a4', '100m Women'),
  ('dede2519-0000-0000-0000-0000000000e3', 'dede2519-0000-0000-0000-0000000000a2', '100m Women');
-- The admin gives Sui three races, one more than the championships held, then takes them back below.
insert into athlete_race_adjustments (athlete_id, season, race_level, delta)
select 'dede2519-0000-0000-0000-0000000000a5', now - 1, 'france_elite', 3 from yr;

create function pg_temp.elite(p_slug text, p_season int)
returns table (races int, scheduled int) language sql as $$
  select p.races, p.scheduled
  from athletes a cross join lateral athlete_participation(a.id) p
  where a.slug = p_slug and p.season = p_season and p.race_level = 'france_elite'
$$;

select results_eq(
  $$select p.* from athletes a cross join lateral admin_athlete_participation(a.id) p
    where a.slug = 'fictelite-usa'$$,
  $$select * from before_elite$$,
  'a France Élite changes nothing in what the suggested price of a foreign athlete reads');
select isnt_empty('select * from before_elite', 'who has a participation to compare');
select is_empty($$select * from pg_temp.elite('fictelite-usa', (select now - 1 from yr))$$,
  'the page of a foreign athlete has no France Élite line');
select results_eq($$select * from pg_temp.elite('fictelite-une', (select now - 1 from yr))$$,
  $$values (1, 2)$$, 'both France Élite count for a French athlete, the one missed included');
select results_eq($$select * from pg_temp.elite('fictelite-bel', (select now - 1 from yr))$$,
  $$values (1, 1)$$, 'only the France Élite they ran counts for a foreign athlete');
select results_eq($$select * from pg_temp.elite('fictelite-sui', (select now - 1 from yr))$$,
  $$values (3, 2)$$, 'the races the admin gave a foreign athlete count, up to the championships held');

update athlete_race_adjustments set delta = -1
where athlete_id = 'dede2519-0000-0000-0000-0000000000a5';
select is_empty($$select * from pg_temp.elite('fictelite-sui', (select now - 1 from yr))$$,
  'no line either once the correction leaves a foreign athlete without a race');

-- The same for a competition of the game, in the current season.
insert into competitions (id, slug, name, starts_on, ends_on, race_level) values
  ('dede2519-0000-0000-0000-0000000000c1', 'fictelite-game', 'France Élite du jeu',
   private.paris_today(), private.paris_today(), 'france_elite');
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('dede2519-0000-0000-0000-0000000000c1', 'fictelite-100', '100 m', 'F',
   now() + interval '2 hours', now() + interval '1 hour');
insert into competition_athletes (competition_id, athlete_id) values
  ('dede2519-0000-0000-0000-0000000000c1', 'dede2519-0000-0000-0000-0000000000a4');
select results_eq(
  $$select a.slug, e.races, e.scheduled from athletes a
    cross join lateral pg_temp.elite(a.slug, (select now from yr)) e
    where a.slug like 'fictelite-%' order by a.slug$$,
  $$values ('fictelite-bel'::text, 1, 1), ('fictelite-deux', 0, 1), ('fictelite-une', 0, 1)$$,
  'a France Élite of the game counts for the French, and for the foreign athlete entered');

-- 1,600 athletes of 20 disciplines, each in 10 of the 40 meetings of the reference season, 4 of
-- them France Élite.
insert into athletes (id, slug, name, country_code, gender, manager_price)
select ('dede2519-1000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'fictmasse-' || n,
       'Fictmasse ' || n, case when n % 4 = 0 then 'FRA' else 'KEN' end,
       case when n % 2 = 0 then 'F' else 'M' end, 5
from generate_series(1, 1600) n;
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select ('dede2519-1000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, d.name, true
from generate_series(1, 1600) n
join (select name, row_number() over (order by name) - 1 as i from disciplines
      where family <> 'relay' order by name limit 20) d on d.i = (n / 2) % 20;
insert into race_history_meetings (id, name, held_on, race_level, source_kind)
select ('dede2519-2000-0000-0000-' || lpad(m::text, 12, '0'))::uuid, 'Meeting masse ' || m,
       make_date(ref, 6, 1) + m, case when m % 10 = 0 then 'france_elite' else 'tour_gold' end,
       'results'
from yr, generate_series(1, 40) m;
insert into race_history_entries (meeting_id, athlete_id, event)
select ('dede2519-2000-0000-0000-' || lpad(m::text, 12, '0'))::uuid,
       ('dede2519-1000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'Event'
from generate_series(1, 1600) n, generate_series(1, 40) m
where (n / 40 + m) % 4 = 0;

create temp table call_clock (label text primary key, at timestamptz not null);
grant select, insert on call_clock to anon;

set local role anon;
insert into call_clock values ('start', clock_timestamp());
insert into call_clock
select 'end', clock_timestamp()
from (select count(*) from athlete_list(null, null, null, null, null, false, null,
                                        'participation', 100, 0)) c;
select cmp_ok(
  (select extract(epoch from max(at) filter (where label = 'end')
                           - max(at) filter (where label = 'start')) from call_clock),
  '<', 1.5, 'a visitor reads the Athletes view of 1,600 athletes in under 1.5 s');
select cmp_ok(
  (select total from athlete_list('fictmasse', null, null, null, null, false, null,
                                  'name', 1, 0)),
  '=', 1600::bigint, 'the 1,600 athletes being in it');
reset role;

select ok(
  not has_function_privilege('anon', 'private.athlete_participation_levels(uuid)', 'execute')
    and not has_function_privilege('authenticated',
                                   'private.athlete_participation_levels(uuid)', 'execute')
    and not has_function_privilege('public',
                                   'private.athlete_participation_levels(uuid)', 'execute'),
  'the rule stays out of reach of the API');
select ok(
  (select prosecdef and proconfig @> array['search_path=public'] from pg_proc
   where oid = 'private.athlete_participation_levels(uuid)'::regprocedure),
  'and keeps its search path');

select * from finish();
rollback;
